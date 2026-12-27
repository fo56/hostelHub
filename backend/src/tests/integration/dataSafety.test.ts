import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import app from '../../app';
import { Hostel } from '../../models/Hostel';
import { Dish } from '../../models/Dish';
import { User } from '../../models/User';
import { MealReview } from '../../models/MealReview';
import { MessMenu } from '../../models/MessMenu';
import { StudentVote } from '../../models/StudentVote';
import { MenuRecommendation } from '../../models/MenuRecommendation';
import { computeMenuRecommendations } from '../../services/menuComputation.service';
import { maybeAutoGenerateMenu } from '../../services/menuAutoGenerate.service';
import { startDatabase, stopDatabase, clearDatabase, seedTwoHostels, bearer, PASSWORD, SeededHostel } from './harness';

let a: SeededHostel;
let b: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  ({ a, b } = await seedTwoHostels());
});

const putSettings = (body: unknown) =>
  request(app).put('/api/admin/settings').set(bearer(a.primaryAdmin)).send(body as object);

describe('saving settings never deletes dishes, reviews or votes', () => {
  it('a save without mealPlan or issueCategories changes neither', async () => {
    await Hostel.updateOne({ _id: a.id }, { issueCategories: [{ name: 'Plumbing' }] });

    const res = await putSettings({ defaultPassword: 'new-default-pass' });
    expect(res.status).toBe(200);

    const hostel = await Hostel.findById(a.id);
    expect(hostel!.mealPlan.map((m) => m.mealName)).toEqual(['Lunch']);
    expect(hostel!.issueCategories.map((c) => c.name)).toEqual(['Plumbing']);
    expect((await Dish.findById(a.dishId))!.status).toBe('ACTIVE');
  });

  it.each([
    ['a missing meal', { mealPlan: [] }],
    ['a null mealPlan', { mealPlan: null }],
    ['a meal without categories', { mealPlan: [{ mealName: 'Lunch' }] }],
    ['malformed issue categories', { issueCategories: 'Plumbing' }],
  ])('refuses %s and changes nothing', async (_label, body) => {
    const res = await putSettings(body);
    expect(res.status).toBe(400);

    const hostel = await Hostel.findById(a.id);
    expect(hostel!.mealPlan[0].categories.map((c) => c.categoryName)).toEqual(['Main Course']);
    const dish = await Dish.findById(a.dishId);
    expect(dish!.status).toBe('ACTIVE');
    expect(dish!.category).toBe('Main Course');
  });

  it('removing a category deactivates its dishes and keeps their reviews and votes', async () => {
    await MealReview.create({ hostelId: a.id, studentId: a.student.id, dishId: a.dishId, mealType: 'Lunch', servedOn: new Date('2026-12-01'), rating: 4 });
    await StudentVote.create({ hostelId: a.id, userId: a.student.id, votes: [{ mealName: 'Lunch', categoryName: 'Main Course', dishes: [a.dishId] }] });

    const res = await putSettings({ mealPlan: [{ mealName: 'Lunch', categories: [{ categoryName: 'Curry' }] }] });
    expect(res.status).toBe(200);

    const dish = await Dish.findById(a.dishId);
    expect(dish).not.toBeNull();
    expect(dish!.status).toBe('INACTIVE');
    expect(await MealReview.countDocuments({ dishId: a.dishId })).toBe(1);
    expect(await StudentVote.countDocuments({ hostelId: a.id, 'votes.dishes': a.dishId })).toBe(1);
  });

  it("removing a category with a replacement moves its dishes there", async () => {
    const res = await putSettings({
      mealPlan: [{ mealName: 'Lunch', categories: [{ categoryName: 'Curry' }] }],
      categoryReassignments: [{ mealName: 'Lunch', oldCategory: 'Main Course', newCategory: 'Curry' }],
    });
    expect(res.status).toBe(200);

    const dish = await Dish.findById(a.dishId);
    expect(dish!.category).toBe('Curry');
    expect(dish!.status).toBe('ACTIVE');
  });
});

describe('deleting the hostel', () => {
  const deleteHostel = (who: SeededHostel['primaryAdmin'], body: object) =>
    request(app).delete('/api/admin/settings/hostel').set(bearer(who)).send(body);

  it('an admin who is not the primary admin cannot delete it', async () => {
    await User.updateOne({ _id: a.usersAdmin.id }, { permissions: ['MANAGE_USERS', 'MANAGE_SETTINGS'] });

    const res = await deleteHostel(a.usersAdmin, { password: PASSWORD });
    expect(res.status).toBe(403);
    expect(await Hostel.findById(a.id)).not.toBeNull();
  });

  it.each([
    ['no password', {}],
    ['a wrong password', { password: 'not-my-password' }],
  ])('the primary admin with %s cannot delete it', async (_label, body) => {
    const res = await deleteHostel(a.primaryAdmin, body);
    expect(res.status).toBe(400);
    expect(await Hostel.findById(a.id)).not.toBeNull();
    expect(await User.countDocuments({ hostelId: a.id })).toBe(4);
  });

  it('the primary admin with their password deletes only their hostel', async () => {
    const res = await deleteHostel(a.primaryAdmin, { password: PASSWORD });
    expect(res.status).toBe(200);

    expect(await Hostel.findById(a.id)).toBeNull();
    expect(await User.countDocuments({ hostelId: a.id })).toBe(0);
    expect(await Dish.countDocuments({ hostelId: a.id })).toBe(0);
    expect(await Hostel.findById(b.id)).not.toBeNull();
    expect(await User.countDocuments({ hostelId: b.id })).toBe(4);
  });
});

describe('deactivated and deleted users are locked out at once', () => {
  it('a deactivated student’s existing token stops working', async () => {
    const before = await request(app).get('/api/student/menu/current').set(bearer(a.student));
    expect(before.status).toBe(200);

    const off = await request(app).patch(`/api/admin/users/${a.student.id}/deactivate`).set(bearer(a.primaryAdmin));
    expect(off.status).toBe(200);

    const after = await request(app).get('/api/student/menu/current').set(bearer(a.student));
    expect(after.status).toBe(401);
  });

  it('a deleted student’s existing token stops working', async () => {
    await User.deleteOne({ _id: a.student.id });
    const res = await request(app).get('/api/student/menu/current').set(bearer(a.student));
    expect(res.status).toBe(401);
  });
});

describe('generated usernames after a delete', () => {
  const create = (body: object) => request(app).post('/api/admin/users').set(bearer(a.primaryAdmin)).send(body);

  it('a new student in a room gets the next free number', async () => {
    // Room 101 has 101.1 from the seed. Add 101.2, then delete 101.1.
    const second = await create({ role: 'STUDENT', roomNo: '101', name: 'Second' });
    expect(second.status).toBe(201);
    expect(second.body.user.username).toBe(`101.2@${a.domain}`);
    await User.deleteOne({ _id: a.student.id });

    const third = await create({ role: 'STUDENT', roomNo: '101', name: 'Third' });
    expect(third.status).toBe(201);
    expect(third.body.user.username).toBe(`101.3@${a.domain}`);
  });

  it('room numbers with capital letters count up like any other', async () => {
    const usernames: string[] = [];
    for (const roomNo of ['F1', 'F1', 'f1', ' F1 ']) {
      const res = await request(app).post('/api/admin/users').set(bearer(a.usersAdmin)).send({ role: 'STUDENT', roomNo });
      expect(res.status).toBe(201);
      usernames.push(res.body.user.username);
    }
    expect(usernames).toEqual([1, 2, 3, 4].map((n) => `f1.${n}@${a.domain}`));
  });

  it('bulk creation makes an account for every row of a room with capital letters', async () => {
    const res = await request(app)
      .post('/api/admin/users/bulk')
      .set(bearer(a.usersAdmin))
      .send({ users: ['G1', 'G1', 'g1'].map((roomNo) => ({ role: 'STUDENT', roomNo })) });
    expect(res.status).toBe(201);
    expect(res.body.createdUsers.map((u: any) => u.username)).toEqual([1, 2, 3].map((n) => `g1.${n}@${a.domain}`));
    // The room is stored as the admin typed it.
    expect(res.body.createdUsers[0].roomNo).toBe('G1');
  });

  it("room numbers don't mix: 10 and 101 are counted separately", async () => {
    const res = await create({ role: 'STUDENT', roomNo: '10', name: 'Ten' });
    expect(res.status).toBe(201);
    expect(res.body.user.username).toBe(`10.1@${a.domain}`);
  });

  it('a new admin gets the next free number', async () => {
    // Seed has admin@, secadmin2@ and secadmin3@. Delete secadmin2.
    await User.deleteOne({ _id: a.usersAdmin.id });

    const res = await create({ role: 'ADMIN', name: 'New admin', permissions: ['MANAGE_MENU'] });
    expect(res.status).toBe(201);
    expect(res.body.user.username).toBe(`secadmin4@${a.domain}`);
  });
});

describe('one review per student, dish and day', () => {
  const review = (body: object) =>
    request(app).post('/api/reviews/submit').set(bearer(a.student))
      .send({ dishId: a.dishId, mealType: 'Lunch', rating: 4, comment: '', ...body });

  it('a second review of the same dish that day is refused, whatever the time', async () => {
    expect((await review({ servedOn: '2026-12-01' })).status).toBe(201);
    expect((await review({ servedOn: '2026-12-01T09:15:00+05:30' })).status).toBe(409);
    expect((await review({ servedOn: '2026-12-01T13:45:00.123Z' })).status).toBe(409);
    expect(await MealReview.countDocuments({ studentId: a.student.id })).toBe(1);

    // Another day is a new meal.
    expect((await review({ servedOn: '2026-12-02' })).status).toBe(201);
  });

  it('refuses a rating that is not a whole number', async () => {
    expect((await review({ servedOn: '2026-12-01', rating: 3.5 })).status).toBe(400);
    expect((await review({ servedOn: '2026-12-01', rating: '4' })).status).toBe(400);
    expect(await MealReview.countDocuments({ studentId: a.student.id })).toBe(0);
  });
});

describe('automatic menu generation from votes', () => {
  const addStudents = async (count: number) => {
    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    const users = await User.insertMany(
      Array.from({ length: count }, (_, i) => ({
        hostelId: a.id, username: `20${i}.1@${a.domain}`, name: `Extra ${i}`, role: 'STUDENT', roomNo: `20${i}`, passwordHash,
      }))
    );
    return users.map((u) => u._id);
  };
  const wantNewMenu = (userIds: mongoose.Types.ObjectId[]) =>
    StudentVote.insertMany(userIds.map((userId) => ({ hostelId: a.id, userId, votes: [], wantsNewMenu: true })));

  it("one student asking for a new menu doesn't trigger a rebuild", async () => {
    await addStudents(2); // 3 active students in all

    const res = await request(app).post('/api/student/votes').set(bearer(a.student)).send({ votes: [], wantsNewMenu: true });
    expect(res.status).toBe(200);

    expect(await maybeAutoGenerateMenu(a.id)).toBe(false);
    expect(await MessMenu.countDocuments({ hostelId: a.id })).toBe(0);
  });

  const liveMenu = () => MessMenu.create({ hostelId: a.id, status: 'PUBLISHED', publishedAt: new Date(), effectiveFrom: new Date(), meals: [] });

  it('half of the active students asking replaces the live menu and clears the requests', async () => {
    const old = await liveMenu();
    const extra = await addStudents(3); // 4 active students in all
    await wantNewMenu(extra.slice(0, 2));

    expect(await maybeAutoGenerateMenu(a.id)).toBe(true);
    const live = await MessMenu.find({ hostelId: a.id, status: 'PUBLISHED' });
    expect(live).toHaveLength(1);
    expect(live[0].publishMethod).toBe('AUTO');
    expect((await MessMenu.findById(old.id))!.status).toBe('ARCHIVED');
    expect(await StudentVote.countDocuments({ hostelId: a.id, wantsNewMenu: true })).toBe(0);
  });

  it('the live menu stays if the new one would have no dishes', async () => {
    const old = await liveMenu();
    await Dish.updateMany({ hostelId: a.id }, { $set: { status: 'INACTIVE' } });
    await wantNewMenu(await addStudents(1));

    expect(await maybeAutoGenerateMenu(a.id)).toBe(false);
    expect((await MessMenu.findById(old.id))!.status).toBe('PUBLISHED');
  });

  it('requests from deactivated students do not count', async () => {
    const extra = await addStudents(3);
    await wantNewMenu(extra.slice(0, 2));
    await User.updateOne({ _id: extra[0] }, { $set: { isActive: false } }); // 1 of 3 active students

    expect(await maybeAutoGenerateMenu(a.id)).toBe(false);
  });

  it('only one build runs at a time per hostel', async () => {
    const extra = await addStudents(1);
    await wantNewMenu(extra);

    const results = await Promise.all([maybeAutoGenerateMenu(a.id), maybeAutoGenerateMenu(a.id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await MessMenu.countDocuments({ hostelId: a.id })).toBe(1);
  });
});

describe('repeating a dish in one submission', () => {
  const vote = (votes: unknown) =>
    request(app).post('/api/student/votes').set(bearer(a.student)).send({ votes });
  const lunch = (dishes: string | string[]) => ({ mealName: 'Lunch', categoryName: 'Main Course', dishes });
  const storedDishes = async () =>
    (await StudentVote.findOne({ userId: a.student.id }).lean())!.votes.flatMap((v) => v.dishes.map(String));

  it('stores one vote per dish, across all rows', async () => {
    const res = await vote([lunch(Array(50).fill(a.dishId)), lunch([a.dishId])]);
    expect(res.status).toBe(200);
    expect(await storedDishes()).toEqual([a.dishId]);
  });

  it('keeps votes for different dishes', async () => {
    const other = await Dish.create({ hostelId: a.id, name: 'Rajma', mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' });
    const res = await vote([lunch([a.dishId, other.id])]);
    expect(res.status).toBe(200);
    expect(await storedDishes()).toEqual([a.dishId, other.id]);
  });

  it('checks a single dish that is not in a list', async () => {
    const res = await vote([lunch(b.dishId)]);
    expect(res.status).toBe(400);
    expect(await StudentVote.countDocuments({ userId: a.student.id })).toBe(0);
  });

  it('repeats saved before this was checked count once, in scores and statistics', async () => {
    const other = await Dish.create({ hostelId: a.id, name: 'Rajma', mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE' });
    await StudentVote.create({ hostelId: a.id, userId: a.student.id, votes: [{ mealName: 'Lunch', categoryName: 'Main Course', dishes: Array(50).fill(a.dishId) }] });
    await StudentVote.create({ hostelId: a.id, userId: a.usersAdmin.id, votes: [{ mealName: 'Lunch', categoryName: 'Main Course', dishes: [other.id] }] });

    await computeMenuRecommendations(a.id);
    const scores = await MenuRecommendation.find({ hostelId: a.id }).lean();
    expect(scores.map((s) => s.voteScore)).toEqual([1, 1]);

    const admin = await request(app).get('/api/admin/reviews/stats').set(bearer(a.primaryAdmin));
    expect(admin.body.votingStats.map((v: any) => v.totalVotes)).toEqual([1, 1]);
    const student = await request(app).get('/api/student/stats').set(bearer(a.student));
    expect(student.body.dishCatalog.map((d: any) => d.totalVotes)).toEqual([1, 1]);
  });
});

describe('votes for a dish that is no longer available', () => {
  it('are left out when loading, so the student can save again', async () => {
    const kept = await Dish.create({ hostelId: a.id, name: 'Kept dish', mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE', itemClass: 'ROTATING' });
    await StudentVote.create({ hostelId: a.id, userId: a.student.id, votes: [{ mealName: 'Lunch', categoryName: 'Main Course', dishes: [a.dishId, kept._id] }] });
    await Dish.updateOne({ _id: a.dishId }, { status: 'INACTIVE' });

    const loaded = await request(app).get('/api/student/votes').set(bearer(a.student));
    expect(loaded.body.votes).toHaveLength(1);
    expect(loaded.body.votes[0].dishes.map((d: any) => d._id)).toEqual([kept.id]);

    const votes = loaded.body.votes.map((v: any) => ({ ...v, dishes: v.dishes.map((d: any) => d._id) }));
    const saved = await request(app).post('/api/student/votes').set(bearer(a.student)).send({ votes });
    expect(saved.status).toBe(200);
  });
});

describe('reviews of a dish', () => {
  const getReviews = (who: SeededHostel['student'], dishId: unknown) =>
    request(app).get(`/api/reviews/dish/${dishId}`).set(bearer(who));

  it('are returned without the names of the students', async () => {
    await MealReview.create({ hostelId: a.id, studentId: a.student.id, dishId: a.dishId, mealType: 'Lunch', servedOn: new Date('2026-12-01'), rating: 4, comment: 'Good' });

    const res = await getReviews(a.student, a.dishId);
    expect(res.status).toBe(200);
    expect(res.body.reviews).toHaveLength(1);
    expect(res.body.reviews[0]).toMatchObject({ rating: 4, comment: 'Good' });
    expect(res.body.reviews[0]).not.toHaveProperty('studentId');
  });

  it('are not visible to another hostel', async () => {
    await MealReview.create({ hostelId: a.id, studentId: a.student.id, dishId: a.dishId, mealType: 'Lunch', servedOn: new Date('2026-12-01'), rating: 4 });
    expect((await getReviews(b.student, a.dishId)).body.reviews).toEqual([]);
  });

  it('need a valid dish id', async () => {
    expect((await getReviews(a.student, 'nope')).status).toBe(400);
  });
});
