import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { inflateSync } from 'zlib';
import app from '../../app';
import { Dish } from '../../models/Dish';
import { Hostel } from '../../models/Hostel';
import { Issue } from '../../models/Issue';
import { MealReview } from '../../models/MealReview';
import { StudentVote } from '../../models/StudentVote';
import { User } from '../../models/User';
import { startDatabase, stopDatabase, clearDatabase, seedTwoHostels, bearer, SeededHostel } from './harness';

let a: SeededHostel;
let b: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  ({ a, b } = await seedTwoHostels());
});

describe('bulk import', () => {
  const importUsers = (users: unknown[]) =>
    request(app).post('/api/admin/users/bulk').set(bearer(a.usersAdmin)).send({ users });

  it('reports how many accounts were created and why each other row was skipped', async () => {
    const res = await importUsers([
      { name: 'Asha', roomNo: '201', role: 'STUDENT' },
      { name: 'No Room', role: 'STUDENT' },
      { name: 'Taken', username: '101.1', role: 'STUDENT' },
      { name: 'Typo', roomNo: '202', role: 'STUDNET' },
      null,
      { name: 'Ravi', roomNo: '203' },
    ]);

    expect(res.status).toBe(201);
    expect(res.body.createdCount).toBe(2);
    expect(res.body.createdUsers.map((u: any) => u.username)).toEqual(['201.1@hostela', '203.1@hostela']);
    expect(res.body.skipped).toEqual([
      { row: 2, name: 'No Room', reason: 'Room number is missing' },
      { row: 3, name: 'Taken', reason: 'Username 101.1@hostela is already taken' },
      { row: 4, name: 'Typo', roomNo: '202', reason: 'Role must be STUDENT or ADMIN' },
      { row: 5, reason: 'Row is not a user' },
    ]);
  });

  it('a row the database refuses is reported and the rest are still created', async () => {
    const res = await importUsers([{ name: { first: 'x' }, roomNo: '301' }, { name: 'Ravi', roomNo: '302' }]);
    expect(res.status).toBe(201);
    expect(res.body.createdCount).toBe(1);
    expect(res.body.skipped).toHaveLength(1);
    expect(res.body.skipped[0]).toMatchObject({ row: 1, roomNo: '301' });
  });
});

describe('default closure remark', () => {
  const settings = () => request(app).get('/api/admin/settings').set(bearer(a.primaryAdmin));
  const save = (body: object) => request(app).put('/api/admin/settings').set(bearer(a.primaryAdmin)).send(body);

  it('is saved and loaded', async () => {
    expect((await settings()).body.defaultResolverNote).toBe('Fixed the issue as requested.');
    expect((await save({ defaultResolverNote: 'Done, thanks.' })).status).toBe(200);
    expect((await settings()).body.defaultResolverNote).toBe('Done, thanks.');
  });

  it('refuses something that is not text', async () => {
    expect((await save({ defaultResolverNote: { a: 1 } })).status).toBe(400);
    expect((await settings()).body.defaultResolverNote).toBe('Fixed the issue as requested.');
  });
});

describe('issue categories in a new hostel', () => {
  const raise = (category: string) =>
    request(app).post('/api/issues').set(bearer(a.student)).send({ category, priority: 'LOW', description: 'Broken' });

  it('students can pick every category Settings shows', async () => {
    const settings = await request(app).get('/api/admin/settings').set(bearer(a.primaryAdmin));
    const offered = await request(app).get('/api/issues/categories').set(bearer(a.student));
    expect(offered.body.categories).toEqual(settings.body.issueCategories.map((c: any) => c.name));
    expect(offered.body.categories).toContain('Plumbing');

    expect((await raise('Plumbing')).status).toBe(201);
    expect((await raise('Not a category')).status).toBe(400);
  });

  it('an admin who saved their own list keeps it', async () => {
    await Hostel.updateOne({ _id: a.id }, { issueCategories: [{ name: 'Wi-Fi' }, { name: 'Lift', isActive: false }] });
    const offered = await request(app).get('/api/issues/categories').set(bearer(a.student));
    expect(offered.body.categories).toEqual(['Wi-Fi']);
    expect((await raise('Plumbing')).status).toBe(400);
  });
});

describe('dish names with special characters', () => {
  const routes = [
    ['an admin', '/api/admin/dishes', () => a.menuAdmin],
    ['a student', '/api/dishes', () => a.student],
  ] as const;

  it.each(routes)('%s can add them, and only a real duplicate is refused', async (_who, path, user) => {
    const add = (name: unknown) =>
      request(app).post(path).set(bearer(user())).send({ name, mealType: 'Lunch', category: 'Main Course' });

    expect((await add('Paneer (dry')).status).toBe(201);
    expect((await add('paneer (DRY ')).status).toBe(409);
    expect((await add('Aloo Gobi')).status).toBe(201);
    // As a pattern this would match "Aloo Gobi"; as a name it is a different dish.
    expect((await add('Aloo.Gobi')).status).toBe(201);
    expect((await add({ $ne: 1 })).status).toBe(400);
  });
});

describe('malformed IDs', () => {
  it.each([
    ['delete', '/api/admin/users/not-an-id'],
    ['put', '/api/admin/dishes/not-an-id'],
    ['patch', '/api/issues/not-an-id/status'],
    ['get', '/api/admin/reviews?dishId=not-an-id'],
  ] as const)('%s %s is a bad request without database details', async (method, path) => {
    const res = await request(app)[method](path).set(bearer(a.primaryAdmin))
      .send(method === 'get' ? undefined : { priceScore: 3, healthScore: 3, status: 'CLOSED' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Invalid ID' });
  });
});

describe('deleting a user', () => {
  it('removes the votes, keeps issues and reviews, and says so', async () => {
    await Issue.create({ hostelId: a.id, raisedBy: a.student.id, raisedByName: 'Student A', roomNo: '101', category: 'Plumbing', priority: 'LOW', description: 'Tap' });
    await MealReview.create({ hostelId: a.id, studentId: a.student.id, dishId: a.dishId, mealType: 'Lunch', servedOn: new Date('2026-12-01'), rating: 4 });
    await StudentVote.create({ hostelId: a.id, userId: a.student.id, votes: [] });

    const res = await request(app).delete(`/api/admin/users/${a.student.id}`).set(bearer(a.usersAdmin));
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('User deleted. Any issues and reviews they submitted were kept.');

    expect(await User.findById(a.student.id)).toBeNull();
    expect(await StudentVote.countDocuments({ userId: a.student.id })).toBe(0);
    expect(await Issue.countDocuments({ raisedBy: a.student.id })).toBe(1);
    expect(await MealReview.countDocuments({ studentId: a.student.id })).toBe(1);

    const log = await request(app).get('/api/admin/dashboard').set(bearer(a.primaryAdmin));
    expect(log.body.recentActivity[0].action).not.toMatch(/all associated records/);
  });
});

describe('issues PDF', () => {
  /** The words in a PDF made by pdfkit: hex strings inside compressed streams. */
  const pdfText = (pdf: Buffer) => {
    const raw = pdf.toString('latin1');
    let text = '';
    for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
      let content: string;
      try {
        content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
      } catch {
        continue;
      }
      for (const line of content.matchAll(/\[(.*?)\] TJ/g)) {
        text += [...line[1].matchAll(/<([0-9a-f]*)>/g)].map((h) => Buffer.from(h[1], 'hex').toString('latin1')).join('') + '\n';
      }
    }
    return text;
  };

  const exported = async (query: string) => {
    const res = await request(app).get(`/api/issues/admin/export.pdf${query}`).set(bearer(a.primaryAdmin)).buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    return [...pdfText(res.body).matchAll(/Description: (\S+)/g)].map((m) => m[1]).sort();
  };

  beforeEach(async () => {
    const issue = (description: string, fields: object) =>
      Issue.create({ hostelId: a.id, raisedBy: a.student.id, raisedByName: 'S', roomNo: '1', description, ...fields });
    await issue('open-tap', { category: 'Plumbing', priority: 'HIGH', status: 'OPEN' });
    await issue('closed-tap', { category: 'Plumbing', priority: 'LOW', status: 'CLOSED' });
    await issue('open-door', { category: 'Carpenter', priority: 'LOW', status: 'OPEN' });
    await Issue.create({ hostelId: b.id, raisedBy: b.student.id, raisedByName: 'S', roomNo: '1', description: 'other-hostel', category: 'Plumbing', priority: 'HIGH' });
  });

  it('contains only the issues that match the filters', async () => {
    expect(await exported('')).toEqual(['closed-tap', 'open-door', 'open-tap']);
    expect(await exported('?status=ALL')).toEqual(['closed-tap', 'open-door', 'open-tap']);
    expect(await exported('?status=ACTIVE')).toEqual(['open-door', 'open-tap']);
    expect(await exported('?status=CLOSED')).toEqual(['closed-tap']);
    expect(await exported('?status=ACTIVE&category=Plumbing')).toEqual(['open-tap']);
    expect(await exported('?priority=LOW')).toEqual(['closed-tap', 'open-door']);
  });

  it('refuses a filter it does not know, rather than exporting everything', async () => {
    for (const query of ['?status=DONE', '?priority=SOON', '?category=a&category=b']) {
      const res = await request(app).get(`/api/issues/admin/export.pdf${query}`).set(bearer(a.primaryAdmin));
      expect(res.status, query).toBe(400);
    }
  });
});

describe('settings an admin without MANAGE_SETTINGS needs', () => {
  it('gives the meal plan and closing remark, and nothing else', async () => {
    const res = await request(app).get('/api/admin/settings/options').set(bearer(a.menuAdmin));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['defaultResolverNote', 'mealPlan']);
    expect(res.body.mealPlan[0].categories[0].categoryName).toBe('Main Course');

    expect((await request(app).get('/api/admin/settings').set(bearer(a.menuAdmin))).status).toBe(403);
    expect((await request(app).get('/api/admin/settings/options').set(bearer(a.student))).status).toBe(403);
  });
});

describe('saving menu rules', () => {
  const always = { '==': [1, 1] };
  const rule = (fields: object) => ({ action: 'LIMIT', appliesTo: { tag: 'Paneer' }, condition: always, max: 2, sourcePhrase: 'Paneer twice', ...fields });
  const confirm = (constraints: unknown, text: unknown = 'rules') =>
    request(app).post('/api/admin/settings/menu-constraints/confirm').set(bearer(a.primaryAdmin)).send({ text, constraints });
  const saved = async () => (await Hostel.findById(a.id).lean())!.menuConstraints;

  it('saves good rules', async () => {
    const res = await confirm([rule({ windowSize: 7 }), rule({ action: 'ALLOW_IF', appliesTo: { dishId: a.dishId }, max: undefined })]);
    expect(res.status).toBe(200);
    expect(await saved()).toHaveLength(2);
    expect((await confirm([], '')).status).toBe(200);
    expect(await saved()).toHaveLength(0);
  });

  it.each([
    ['an unknown action', () => rule({ action: 'NEVER' })],
    ['a limit without a number', () => rule({ max: undefined })],
    ['a fractional limit', () => rule({ max: 1.5 })],
    ['a negative window', () => rule({ windowSize: -1 })],
    ['an empty condition', () => rule({ condition: {} })],
    ['no condition', () => rule({ condition: undefined })],
    ['an unknown operator', () => rule({ condition: { nope: [1] } })],
    ['an unknown meal', () => rule({ appliesTo: { mealType: 'Brunch' } })],
    ['no target', () => rule({ appliesTo: undefined })],
    ["another hostel's dish", () => rule({ appliesTo: { dishId: b.dishId } })],
    ['a malformed dish ID', () => rule({ appliesTo: { dishId: 'nope' } })],
    ['no description', () => rule({ sourcePhrase: '' })],
    ['a rule that is not an object', () => null],
  ])('refuses %s and keeps the old rules', async (_label, bad) => {
    await confirm([rule({})]);
    const res = await confirm([rule({}), bad()]);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^These rules were not saved/);
    expect(await saved()).toHaveLength(1);
  });

  it('refuses rules text that is not text', async () => {
    expect((await confirm([], { a: 1 })).status).toBe(400);
  });
});

it('a server error hides its details', async () => {
  // An access token for a hostel that no longer exists makes the menu builder throw.
  await mongoose.connection.collection('hostels').deleteOne({ _id: new mongoose.Types.ObjectId(a.id) });
  const res = await request(app).post('/api/admin/menu/generate').set(bearer(a.menuAdmin));
  expect(res.status).toBe(500);
  expect(res.body).toEqual({ message: 'Internal server error' });
});

it('unreadable JSON is still a bad request', async () => {
  const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{oops');
  expect(res.status).toBe(400);
});

describe('dish names', () => {
  it('can repeat in another meal, but not within one meal', async () => {
    const add = (mealType: string) =>
      request(app).post('/api/admin/dishes').set(bearer(a.primaryAdmin))
        .send({ name: 'Poha Special', mealType, category: 'Main Course', priceScore: 3, healthScore: 3 });
    expect((await add('Breakfast')).status).toBe(201);
    expect((await add('Dinner')).status).toBe(201);
    const again = await add('Dinner');
    expect(again.body.message).toBe('This dish already exists for Dinner');
  });

  it('an edit cannot blank a name or repeat another dish of the meal', async () => {
    const dish = await Dish.create({ hostelId: a.id, name: 'Kheer', mealType: 'Dinner', category: 'Main Course', status: 'ACTIVE' });
    await Dish.create({ hostelId: a.id, name: 'Halwa', mealType: 'Dinner', category: 'Main Course', status: 'ACTIVE' });
    const rename = (name: string) =>
      request(app).put(`/api/admin/dishes/${dish.id}`).set(bearer(a.primaryAdmin))
        .send({ name, mealType: 'Dinner', category: 'Main Course', priceScore: 3, healthScore: 3 });
    expect((await rename('halwa')).status).toBe(409);
    expect((await rename('  ')).status).toBe(400);
    expect((await rename('KHEER')).status).toBe(200);
  });
});

describe('generating a menu without dishes', () => {
  it('is refused, so an empty menu cannot be published', async () => {
    await Dish.deleteMany({ hostelId: a.id });
    const res = await request(app).post('/api/admin/menu/generate').set(bearer(a.primaryAdmin));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Add some dishes before generating a menu.');
  });
});
