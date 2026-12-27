import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { User } from '../../models/User';
import { Dish } from '../../models/Dish';
import { startDatabase, stopDatabase, clearDatabase, seedTwoHostels, bearer, SeededHostel } from './harness';

let a: SeededHostel;
let b: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  ({ a, b } = await seedTwoHostels());
});

describe('cross-hostel access to users returns 404 and changes nothing', () => {
  const routes = (targetId: string) => [
    { method: 'put', path: `/api/admin/users/${targetId}`, body: { name: 'Hijacked', roomNo: '999' } },
    { method: 'patch', path: `/api/admin/users/${targetId}/deactivate` },
    { method: 'patch', path: `/api/admin/users/${targetId}/reactivate` },
    { method: 'post', path: `/api/admin/users/${targetId}/reset-password` },
    { method: 'delete', path: `/api/admin/users/${targetId}` },
  ] as const;

  it.each(['primaryAdmin', 'usersAdmin'] as const)("hostel A's %s can't touch hostel B's student", async (who) => {
    for (const route of routes(b.student.id)) {
      const res = await (request(app) as any)[route.method](route.path)
        .set(bearer(a[who]))
        .send((route as any).body ?? {});
      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(404);
    }

    const student = await User.findById(b.student.id);
    expect(student).not.toBeNull();
    expect(student!.name).toBe('Student B');
    expect(student!.roomNo).toBe('101');
    expect(student!.isActive).toBe(true);
  });

  it("hostel A's primary admin can't change hostel B's admins' permissions", async () => {
    const res = await request(app)
      .put(`/api/admin/users/${b.usersAdmin.id}`)
      .set(bearer(a.primaryAdmin))
      .send({ permissions: [] });
    expect(res.status).toBe(404);

    const admin = await User.findById(b.usersAdmin.id);
    expect(admin!.permissions).toEqual(['MANAGE_USERS']);
  });

  it("the user list only shows the admin's own hostel", async () => {
    const res = await request(app).get('/api/admin/users').set(bearer(a.primaryAdmin));
    expect(res.status).toBe(200);
    expect(res.body.users.length).toBeGreaterThan(0);
    for (const u of res.body.users) {
      expect(u.hostelId).toBe(a.id);
    }
  });
});

describe('cross-hostel access to dishes returns 404 and changes nothing', () => {
  it("hostel A's menu admin can't touch hostel B's dish", async () => {
    const id = b.dishId;
    const attempts = [
      request(app).patch(`/api/admin/dishes/${id}/toggle-status`).set(bearer(a.menuAdmin)).send({ status: 'INACTIVE' }),
      request(app).put(`/api/admin/dishes/${id}`).set(bearer(a.menuAdmin)).send({ name: 'Hijacked', mealType: 'Lunch', category: 'Main Course', priceScore: 3, healthScore: 3 }),
      request(app).post(`/api/admin/dishes/${id}/approve`).set(bearer(a.menuAdmin)).send({ priceScore: 3, healthScore: 3 }),
      request(app).post(`/api/admin/dishes/${id}/reject`).set(bearer(a.menuAdmin)).send({ reason: 'nope' }),
      request(app).delete(`/api/admin/dishes/${id}`).set(bearer(a.menuAdmin)),
    ];
    for (const attempt of attempts) {
      const res = await attempt;
      expect(res.status, `${(res as any).req?.method} ${(res as any).req?.path}`).toBe(404);
    }

    const dish = await Dish.findById(id);
    expect(dish).not.toBeNull();
    expect(dish!.name).toBe('Dal B');
    expect(dish!.status).toBe('ACTIVE');
  });

  it("the dish list only shows the admin's own hostel", async () => {
    const res = await request(app).get('/api/admin/dishes').set(bearer(a.menuAdmin));
    expect(res.status).toBe(200);
    expect(res.body.map((d: any) => d._id)).toEqual([a.dishId]);
  });
});

describe('dish status toggle', () => {
  it('changes the status of a dish in the same hostel', async () => {
    const res = await request(app)
      .patch(`/api/admin/dishes/${a.dishId}/toggle-status`)
      .set(bearer(a.menuAdmin))
      .send({ status: 'INACTIVE', note: 'Out of season' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('INACTIVE');
  });

  it.each(['foo', '', null, 42, ['ACTIVE']])('rejects status %j with 400', async (status) => {
    const res = await request(app)
      .patch(`/api/admin/dishes/${a.dishId}/toggle-status`)
      .set(bearer(a.menuAdmin))
      .send({ status });
    expect(res.status).toBe(400);
    expect((await Dish.findById(a.dishId))!.status).toBe('ACTIVE');
  });

  it('returns 404 for a malformed dish ID instead of a 500', async () => {
    const res = await request(app)
      .patch('/api/admin/dishes/not-an-id/toggle-status')
      .set(bearer(a.menuAdmin))
      .send({ status: 'ACTIVE' });
    expect(res.status).toBe(404);
  });
});

describe('missing permission returns 403', () => {
  it('an admin without MANAGE_USERS cannot use any user route', async () => {
    const id = a.student.id;
    const attempts = [
      request(app).get('/api/admin/users'),
      request(app).post('/api/admin/users').send({ role: 'STUDENT', roomNo: '202' }),
      request(app).post('/api/admin/users/bulk').send({ users: [{ role: 'STUDENT', roomNo: '202' }] }),
      request(app).put(`/api/admin/users/${id}`).send({ name: 'x' }),
      request(app).patch(`/api/admin/users/${id}/deactivate`),
      request(app).patch(`/api/admin/users/${id}/reactivate`),
      request(app).post(`/api/admin/users/${id}/reset-password`),
      request(app).delete(`/api/admin/users/${id}`),
    ];
    for (const attempt of attempts) {
      const res = await attempt.set(bearer(a.menuAdmin));
      expect(res.status, `${(res as any).req?.method} ${(res as any).req?.path}`).toBe(403);
    }
    expect(await User.countDocuments({ hostelId: a.id })).toBe(4);
  });

  it('an admin without MANAGE_MENU cannot use any dish route', async () => {
    const id = a.dishId;
    const attempts = [
      request(app).get('/api/admin/dishes'),
      request(app).post('/api/admin/dishes').send({ name: 'Paneer', mealType: 'Lunch', category: 'Main Course' }),
      request(app).put(`/api/admin/dishes/${id}`).send({ name: 'x', priceScore: 3, healthScore: 3 }),
      request(app).patch(`/api/admin/dishes/${id}/toggle-status`).send({ status: 'INACTIVE' }),
      request(app).post(`/api/admin/dishes/${id}/approve`).send({ priceScore: 3, healthScore: 3 }),
      request(app).post(`/api/admin/dishes/${id}/reject`).send({ reason: 'x' }),
      request(app).delete(`/api/admin/dishes/${id}`),
    ];
    for (const attempt of attempts) {
      const res = await attempt.set(bearer(a.usersAdmin));
      expect(res.status, `${(res as any).req?.method} ${(res as any).req?.path}`).toBe(403);
    }
    expect((await Dish.findById(id))!.status).toBe('ACTIVE');
  });

  it('a student cannot use admin user or dish routes', async () => {
    const userRes = await request(app).get('/api/admin/users').set(bearer(a.student));
    const dishRes = await request(app).patch(`/api/admin/dishes/${a.dishId}/toggle-status`).set(bearer(a.student)).send({ status: 'INACTIVE' });
    expect(userRes.status).toBe(403);
    expect(dishRes.status).toBe(403);
  });
});
