import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { User } from '../../models/User';
import { Hostel } from '../../models/Hostel';
import {
  startDatabase, stopDatabase, clearDatabase, seedTwoHostels, bearer,
  issueRefreshToken, refreshTokenCount, SeededHostel,
} from './harness';

let a: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  ({ a } = await seedTwoHostels());
});

const permissionsOf = async (id: string) => [...((await User.findById(id))!.permissions)].sort();

describe('changing permissions through PUT /admin/users/:id', () => {
  it('an admin cannot grant themselves more permissions', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.usersAdmin.id}`)
      .set(bearer(a.usersAdmin))
      .send({ permissions: ['MANAGE_USERS', 'MANAGE_SETTINGS'] });
    expect(res.status).toBe(403);
    expect(await permissionsOf(a.usersAdmin.id)).toEqual(['MANAGE_USERS']);
  });

  it('a non-primary admin cannot change another admin\'s permissions', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.menuAdmin.id}`)
      .set(bearer(a.usersAdmin))
      .send({ permissions: ['MANAGE_MENU', 'MANAGE_USERS'] });
    expect(res.status).toBe(403);
    expect(await permissionsOf(a.menuAdmin.id)).toEqual(['MANAGE_MENU']);
  });

  it('a non-primary admin cannot rename or demote the primary admin', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.primaryAdmin.id}`)
      .set(bearer(a.usersAdmin))
      .send({ name: 'Not the boss', permissions: [] });
    expect(res.status).toBe(403);
    const primary = await User.findById(a.primaryAdmin.id);
    expect(primary!.name).toBe('Primary A');
    expect(primary!.permissions).toHaveLength(4);
  });

  it('the primary admin cannot change their own permissions', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.primaryAdmin.id}`)
      .set(bearer(a.primaryAdmin))
      .send({ permissions: [] });
    expect(res.status).toBe(403);
  });

  it('the primary admin can change another admin\'s permissions, which signs that admin out', async () => {
    await issueRefreshToken(a.menuAdmin.id);
    expect(await refreshTokenCount(a.menuAdmin.id)).toBe(1);

    const res = await request(app)
      .put(`/api/admin/users/${a.menuAdmin.id}`)
      .set(bearer(a.primaryAdmin))
      .send({ permissions: ['MANAGE_MENU', 'MANAGE_ISSUES'] });
    expect(res.status).toBe(200);
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(await permissionsOf(a.menuAdmin.id)).toEqual(['MANAGE_ISSUES', 'MANAGE_MENU']);
    expect(await refreshTokenCount(a.menuAdmin.id)).toBe(0);
  });

  it('rejects permission names outside the enum', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.menuAdmin.id}`)
      .set(bearer(a.primaryAdmin))
      .send({ permissions: ['SUPER_ADMIN'] });
    expect(res.status).toBe(400);
    expect(await permissionsOf(a.menuAdmin.id)).toEqual(['MANAGE_MENU']);
  });

  it('cannot give permissions to a student', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.student.id}`)
      .set(bearer(a.primaryAdmin))
      .send({ permissions: ['MANAGE_USERS'] });
    expect(res.status).toBe(400);
    expect(await permissionsOf(a.student.id)).toEqual([]);
  });

  it('a users admin can still edit a student\'s name and room', async () => {
    const res = await request(app)
      .put(`/api/admin/users/${a.student.id}`)
      .set(bearer(a.usersAdmin))
      .send({ name: 'Renamed', roomNo: '202' });
    expect(res.status).toBe(200);
    const student = await User.findById(a.student.id);
    expect(student!.name).toBe('Renamed');
    expect(student!.roomNo).toBe('202');
  });
});

describe('creating admins only hands out permissions the creator holds', () => {
  it('a users admin cannot create an admin with MANAGE_SETTINGS', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(a.usersAdmin))
      .send({ role: 'ADMIN', name: 'Sneaky', permissions: ['MANAGE_USERS', 'MANAGE_SETTINGS'] });
    expect(res.status).toBe(403);
    expect(await User.countDocuments({ hostelId: a.id, role: 'ADMIN' })).toBe(3);
  });

  it('a users admin can create an admin with a subset of their own permissions', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(a.usersAdmin))
      .send({ role: 'ADMIN', name: 'Helper', permissions: ['MANAGE_USERS'] });
    expect(res.status).toBe(201);
    const created = await User.findById(res.body.user.id);
    expect(created!.permissions).toEqual(['MANAGE_USERS']);
  });

  it('bulk import refuses the whole batch if one admin row asks for too much', async () => {
    const res = await request(app)
      .post('/api/admin/users/bulk')
      .set(bearer(a.usersAdmin))
      .send({
        users: [
          { role: 'STUDENT', roomNo: '301' },
          { role: 'ADMIN', name: 'Sneaky', permissions: ['MANAGE_SETTINGS'] },
        ],
      });
    expect(res.status).toBe(403);
    expect(await User.countDocuments({ hostelId: a.id })).toBe(4);
  });

  it('the primary admin can create an admin with any permission', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(a.primaryAdmin))
      .send({ role: 'ADMIN', name: 'Settings', permissions: ['MANAGE_SETTINGS'] });
    expect(res.status).toBe(201);
  });
});

describe('no hard-coded fallback password', () => {
  beforeEach(async () => {
    await Hostel.updateOne({ _id: a.id }, { defaultPassword: '' });
  });

  it('creating a user without a password fails until a default password is set', async () => {
    const res = await request(app)
      .post('/api/admin/users')
      .set(bearer(a.primaryAdmin))
      .send({ role: 'STUDENT', roomNo: '401' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/default student password/i);
    expect(await User.countDocuments({ hostelId: a.id, roomNo: '401' })).toBe(0);
  });

  it('bulk import fails as a whole when any row lacks a password and there is no default', async () => {
    const res = await request(app)
      .post('/api/admin/users/bulk')
      .set(bearer(a.primaryAdmin))
      .send({ users: [{ role: 'STUDENT', roomNo: '402', password: 'given-password' }, { role: 'STUDENT', roomNo: '403' }] });
    expect(res.status).toBe(400);
    expect(await User.countDocuments({ hostelId: a.id, roomNo: { $in: ['402', '403'] } })).toBe(0);
  });

  it('uses the hostel default password once one is set', async () => {
    await Hostel.updateOne({ _id: a.id }, { defaultPassword: 'hostel-a-welcome' });
    const res = await request(app)
      .post('/api/admin/users/bulk')
      .set(bearer(a.primaryAdmin))
      .send({ users: [{ role: 'STUDENT', roomNo: '404' }] });
    expect(res.status).toBe(201);
    expect(res.body.createdUsers[0].rawPassword).toBe('hostel-a-welcome');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ username: res.body.createdUsers[0].username, password: 'abcdefgh' });
    expect(login.status).toBe(401);
  });
});
