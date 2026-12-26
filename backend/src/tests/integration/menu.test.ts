import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../app';
import { MessMenu } from '../../models/MessMenu';
import { Dish } from '../../models/Dish';
import { ActivityLog } from '../../models/ActivityLog';
import { Hostel } from '../../models/Hostel';
import { StudentVote } from '../../models/StudentVote';
import { buildMessMenu } from '../../services/menuBuilder.service';
import { computeMenuRecommendations } from '../../services/menuComputation.service';
import { archiveDuplicatePublishedMenus } from '../../services/menuMigration.service';
import { startDatabase, stopDatabase, clearDatabase, seedTwoHostels, bearer, SeededHostel } from './harness';

let a: SeededHostel;
let b: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  ({ a, b } = await seedTwoHostels());
});

const mealsWith = (dishId: string) => [
  {
    mealName: 'Lunch',
    slots: Array.from({ length: 7 }, () => ({
      status: 'SCHEDULED',
      fixedItems: [],
      rotatingItems: [{ category: 'Main Course', item: dishId }],
    })),
  },
];

const createMenu = (hostel: SeededHostel, fields: Record<string, unknown> = {}) =>
  MessMenu.create({ hostelId: hostel.id, status: 'DRAFT', meals: mealsWith(hostel.dishId), ...fields });

const rotatingIds = async (menuId: unknown) => {
  const menu = await MessMenu.findById(menuId).lean();
  return menu!.meals.flatMap((m) => m.slots.flatMap((s) => s.rotatingItems.map((ri) => String(ri.item))));
};

describe('publishing a menu', () => {
  it('leaves exactly one published menu and dates the hand-over', async () => {
    const first = await createMenu(a, { variantLabel: 'First' });
    const second = await createMenu(a, { variantLabel: 'Second' });

    let res = await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({ menuId: first.id });
    expect(res.status).toBe(200);

    const third = await createMenu(a, { variantLabel: 'Third' });
    res = await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({ menuId: third.id });
    expect(res.status).toBe(200);

    const published = await MessMenu.find({ hostelId: a.id, status: 'PUBLISHED' });
    expect(published.map((m) => m.id)).toEqual([third.id]);
    expect(published[0].effectiveFrom).toBeInstanceOf(Date);
    expect(published[0].effectiveTo).toBeNull();

    const old = await MessMenu.findById(first.id);
    expect(old!.status).toBe('ARCHIVED');
    expect(old!.effectiveFrom).toBeInstanceOf(Date);
    expect(old!.effectiveTo!.getTime()).toBe(published[0].effectiveFrom!.getTime());

    // The other draft from the first round was archived when the first menu went live.
    expect((await MessMenu.findById(second.id))!.status).toBe('ARCHIVED');
  });

  it('students see the menu published last', async () => {
    const first = await createMenu(a, { variantLabel: 'First' });
    await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({ menuId: first.id });

    const newDish = await Dish.create({ hostelId: a.id, name: 'Rajma A', mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' });
    const second = await MessMenu.create({ hostelId: a.id, status: 'DRAFT', meals: mealsWith(newDish.id) });
    await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({ menuId: second.id });

    const res = await request(app).get('/api/student/menu/current').set(bearer(a.student));
    expect(res.status).toBe(200);
    expect(res.body.meals[0].slots[0].rotatingItems[0].item.name).toBe('Rajma A');
  });

  it("doesn't publish a menu that isn't a draft, or another hostel's menu", async () => {
    const live = await createMenu(a, { status: 'PUBLISHED', publishedAt: new Date() });
    const archived = await createMenu(a, { status: 'ARCHIVED' });
    const other = await createMenu(b);

    for (const menuId of [live.id, archived.id]) {
      const res = await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({ menuId });
      expect(res.status).toBe(409);
    }
    const res = await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({ menuId: other.id });
    expect(res.status).toBe(404);
    const bad = await request(app).post('/api/admin/menu/publish').set(bearer(a.menuAdmin)).send({});
    expect(bad.status).toBe(400);

    expect((await MessMenu.findById(live.id))!.status).toBe('PUBLISHED');
    expect((await MessMenu.findById(archived.id))!.status).toBe('ARCHIVED');
    expect((await MessMenu.findById(other.id))!.status).toBe('DRAFT');
  });

  it('the database refuses a second published menu in the same hostel', async () => {
    await createMenu(a, { status: 'PUBLISHED' });
    await expect(createMenu(a, { status: 'PUBLISHED' })).rejects.toMatchObject({ code: 11000 });
    // Other hostels are not affected.
    await expect(createMenu(b, { status: 'PUBLISHED' })).resolves.toBeTruthy();
  });

  it('the migration keeps only the newest published menu in each hostel', async () => {
    await MessMenu.collection.dropIndex('one_published_menu_per_hostel');
    try {
      const older = await createMenu(a, { status: 'PUBLISHED', publishedAt: new Date('2026-01-01') });
      const newer = await createMenu(a, { status: 'PUBLISHED', publishedAt: new Date('2026-02-01') });
      const onlyB = await createMenu(b, { status: 'PUBLISHED', publishedAt: new Date('2026-01-01') });

      expect(await archiveDuplicatePublishedMenus()).toBe(1);
      expect((await MessMenu.findById(older.id))!.status).toBe('ARCHIVED');
      expect((await MessMenu.findById(newer.id))!.status).toBe('PUBLISHED');
      expect((await MessMenu.findById(onlyB.id))!.status).toBe('PUBLISHED');
      expect(await archiveDuplicatePublishedMenus()).toBe(0);
    } finally {
      await MessMenu.createIndexes();
    }
  });
});

describe('editing a menu', () => {
  it('edits land on the chosen menu and nowhere else', async () => {
    const live = await createMenu(a, { status: 'PUBLISHED', publishedAt: new Date() });
    const draftOne = await createMenu(a);
    const draftTwo = await createMenu(a);
    const newDish = await Dish.create({ hostelId: a.id, name: 'Chole A', mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' });

    const res = await request(app)
      .put('/api/admin/menu/update')
      .set(bearer(a.menuAdmin))
      .send({ menuId: draftTwo.id, meals: mealsWith(newDish.id) });
    expect(res.status).toBe(200);

    expect(new Set(await rotatingIds(draftTwo._id))).toEqual(new Set([newDish.id]));
    expect(new Set(await rotatingIds(draftOne._id))).toEqual(new Set([a.dishId]));
    expect(new Set(await rotatingIds(live._id))).toEqual(new Set([a.dishId]));
  });

  it('accepts populated dishes the way the admin page sends them', async () => {
    const draft = await createMenu(a);
    const meals = mealsWith(a.dishId).map((m) => ({
      ...m,
      slots: m.slots.map((s) => ({ ...s, rotatingItems: s.rotatingItems.map((ri) => ({ ...ri, item: { _id: ri.item, name: 'Dal A' } })) })),
    }));
    const res = await request(app).put('/api/admin/menu/update').set(bearer(a.menuAdmin)).send({ menuId: draft.id, meals });
    expect(res.status).toBe(200);
    expect(new Set(await rotatingIds(draft._id))).toEqual(new Set([a.dishId]));
  });

  it('refuses a missing menuId, a non-draft menu and another hostel', async () => {
    const live = await createMenu(a, { status: 'PUBLISHED', publishedAt: new Date() });
    const other = await createMenu(b);
    const meals = mealsWith(a.dishId);

    const cases = [
      { body: { meals }, status: 400 },
      { body: { menuId: 'not-an-id', meals }, status: 400 },
      { body: { menuId: live.id, meals }, status: 409 },
      { body: { menuId: other.id, meals }, status: 404 },
    ];
    for (const c of cases) {
      const res = await request(app).put('/api/admin/menu/update').set(bearer(a.menuAdmin)).send(c.body);
      expect(res.status, JSON.stringify(c.body.menuId)).toBe(c.status);
    }

    expect(new Set(await rotatingIds(other._id))).toEqual(new Set([b.dishId]));
  });

  it("refuses dishes from another hostel or that aren't active", async () => {
    const draft = await createMenu(a);
    const inactive = await Dish.create({ hostelId: a.id, name: 'Old A', mealType: 'Lunch', category: 'Main Course', status: 'INACTIVE' });

    for (const dishId of [b.dishId, inactive.id, new mongoose.Types.ObjectId().toString()]) {
      const res = await request(app)
        .put('/api/admin/menu/update')
        .set(bearer(a.menuAdmin))
        .send({ menuId: draft.id, meals: mealsWith(dishId) });
      expect(res.status).toBe(400);
    }
    expect(new Set(await rotatingIds(draft._id))).toEqual(new Set([a.dishId]));
  });
});

describe('deleting a menu', () => {
  it('deletes only the chosen menu', async () => {
    const keep = await createMenu(a, { status: 'ARCHIVED' });
    const target = await createMenu(a, { status: 'ARCHIVED' });

    const res = await request(app).delete(`/api/admin/menu/${target.id}`).set(bearer(a.menuAdmin));
    expect(res.status).toBe(200);
    expect(await MessMenu.findById(target.id)).toBeNull();
    expect(await MessMenu.findById(keep.id)).not.toBeNull();
  });

  it('a bad or unknown ID deletes nothing', async () => {
    await createMenu(a, { status: 'ARCHIVED' });
    await createMenu(a);
    await createMenu(b, { status: 'ARCHIVED' });
    const other = await MessMenu.findOne({ hostelId: b.id });

    const cases = [
      { id: 'not-an-id', status: 400 },
      { id: new mongoose.Types.ObjectId().toString(), status: 404 },
      { id: other!.id, status: 404 },
    ];
    for (const c of cases) {
      const res = await request(app).delete(`/api/admin/menu/${c.id}`).set(bearer(a.menuAdmin));
      expect(res.status, c.id).toBe(c.status);
    }
    expect(await MessMenu.countDocuments()).toBe(3);
  });

  it("won't delete the published menu", async () => {
    const live = await createMenu(a, { status: 'PUBLISHED', publishedAt: new Date() });
    const res = await request(app).delete(`/api/admin/menu/${live.id}`).set(bearer(a.menuAdmin));
    expect(res.status).toBe(409);
    expect(await MessMenu.findById(live.id)).not.toBeNull();
  });
});

describe('dashboard activity', () => {
  it('lists the newest 15 entries, newest first', async () => {
    const admin = new mongoose.Types.ObjectId(a.primaryAdmin.id);
    const base = Date.now() - 60 * 60 * 1000;
    // Insert oldest first, so the natural order is the opposite of the expected one.
    await ActivityLog.collection.insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        hostelId: new mongoose.Types.ObjectId(a.id),
        userId: admin,
        action: `ACTION_${i}`,
        createdAt: new Date(base + i * 1000),
        updatedAt: new Date(base + i * 1000),
      }))
    );

    const res = await request(app).get('/api/admin/dashboard').set(bearer(a.primaryAdmin));
    expect(res.status).toBe(200);
    expect(res.body.recentActivity.map((e: any) => e.action)).toEqual(
      Array.from({ length: 15 }, (_, i) => `ACTION_${19 - i}`)
    );
  });
});

describe("today's menu in India time", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the hostel's day between midnight and 5:30 AM India time", async () => {
    // A different dish on each day, so the day picked is visible.
    const dishes = await Promise.all(
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) =>
        Dish.create({ hostelId: a.id, name: `Dish ${d}`, mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' })
      )
    );
    await MessMenu.create({
      hostelId: a.id,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      meals: [{
        mealName: 'Lunch',
        slots: dishes.map((d) => ({ status: 'SCHEDULED', fixedItems: [], rotatingItems: [{ category: 'Main Course', item: d._id }] })),
      }],
    });

    // 00:30 on Wednesday 23 Dec in India; still Tuesday 22 Dec in UTC.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T19:00:00Z'));

    const res = await request(app).get('/api/student/menu/today').set(bearer(a.student));
    expect(res.status).toBe(200);
    expect(res.body.date).toBe('2026-12-23');
    expect(res.body.dayIndex).toBe(2);
    expect(res.body.meals[0].slot.rotatingItems[0].item.name).toBe('Dish Wed');
  });

  it("accepts a review for the hostel's today before 5:30 AM India time", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T19:00:00Z'));

    const review = (servedOn: string) =>
      request(app).post('/api/reviews/submit').set(bearer(a.student))
        .send({ dishId: a.dishId, mealType: 'Lunch', rating: 4, comment: '', servedOn });

    expect((await review('2026-12-23')).status).toBe(201);
    expect((await review('2026-12-24')).status).toBe(400);
  });
});

describe('menu rules for one dish', () => {
  const always = { '==': [1, 1] };
  const never = { '==': [1, 2] };

  // Days (0 = Monday) on which hostel A's own dish is served in a new draft.
  const daysServed = async (rules: Record<string, unknown>[]) => {
    await Hostel.updateOne({ _id: a.id }, { menuConstraints: rules.map((r) => ({ sourcePhrase: 'test rule', ...r })) });
    const menu = await buildMessMenu(a.id);
    expect(menu.solverFailures).toEqual([]);
    return menu.meals[0].slots.flatMap((s, day) => (s.rotatingItems.some((ri) => String(ri.item) === a.dishId) ? [day] : []));
  };

  beforeEach(async () => {
    for (const name of ['Rajma', 'Chole', 'Kadhi', 'Paneer']) {
      await Dish.create({ hostelId: a.id, name, mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' });
    }
    // Make the dish the favourite, so only a rule can keep it off the menu.
    await StudentVote.create({ hostelId: a.id, userId: a.student.id, votes: [{ mealName: 'Lunch', categoryName: 'Main Course', dishes: [a.dishId] }] });
    await computeMenuRecommendations(a.id);
  });

  it('without rules the favourite is served more than once', async () => {
    expect((await daysServed([])).length).toBeGreaterThan(1);
  });

  it('"never serve this dish" keeps it off the menu', async () => {
    expect(await daysServed([{ action: 'ALLOW_IF', appliesTo: { dishId: a.dishId }, condition: never }])).toEqual([]);
  });

  it('a limit of zero keeps it off the menu too', async () => {
    expect(await daysServed([{ action: 'LIMIT', appliesTo: { dishId: a.dishId }, condition: always, max: 0 }])).toEqual([]);
    expect(await daysServed([{ action: 'LIMIT', appliesTo: { dishId: a.dishId }, condition: always, max: 0, windowSize: 2 }])).toEqual([]);
  });

  it('a limit on one dish is respected', async () => {
    expect(await daysServed([{ action: 'LIMIT', appliesTo: { dishId: a.dishId }, condition: always, max: 1 }])).toHaveLength(1);
  });

  it('a dish required on some days is served on them', async () => {
    const monday = { '==': [{ var: 'day' }, 0] };
    expect(await daysServed([{ action: 'REQUIRE_IF', appliesTo: { dishId: a.dishId }, condition: monday }])).toContain(0);
  });

  it('a dish required every day is served every day, beyond the default variety limit', async () => {
    expect(await daysServed([{ action: 'REQUIRE_IF', appliesTo: { dishId: a.dishId }, condition: always }])).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('a rule for one dish leaves the others alone', async () => {
    const other = await Dish.findOne({ hostelId: a.id, name: 'Rajma' });
    expect((await daysServed([{ action: 'ALLOW_IF', appliesTo: { dishId: other!.id }, condition: never }])).length).toBeGreaterThan(1);
  });
});

describe('deleting a dish', () => {
  it('removes it from every menu that used it and leaves other dishes alone', async () => {
    const other = await Dish.create({ hostelId: a.id, name: 'Other dish', mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' });
    const meals = mealsWith(a.dishId);
    meals[0].slots[0].rotatingItems[0].item = other.id;
    const draft = await createMenu(a, { meals });
    const published = await createMenu(a, { status: 'PUBLISHED' });

    const res = await request(app).delete(`/api/admin/dishes/${a.dishId}`).set(bearer(a.menuAdmin));
    expect(res.status).toBe(200);
    expect(await rotatingIds(draft.id)).toEqual([other.id]);
    expect(await rotatingIds(published.id)).toEqual([]);

    // The editor sends back what the preview returned, so the draft must still save.
    const preview = await request(app).get('/api/admin/menu/preview').set(bearer(a.menuAdmin));
    const saved = await request(app).put('/api/admin/menu/update').set(bearer(a.menuAdmin))
      .send({ menuId: draft.id, meals: preview.body[0].meals });
    expect(saved.status).toBe(200);
  });
});
