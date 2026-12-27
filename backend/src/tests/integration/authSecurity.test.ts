import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { resetRateLimits } from '../../middlewares/rateLimit.middleware';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { User } from '../../models/User';
import {
  startDatabase, stopDatabase, clearDatabase, seedTwoHostels, bearer,
  issueRefreshToken, refreshTokenCount, PASSWORD, SeededHostel,
} from './harness';

let a: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  await resetRateLimits();
  ({ a } = await seedTwoHostels());
});

// Each test uses its own client IP, so the per-IP limiters don't leak between tests.
let ipCounter = 1;
const freshIp = () => `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

describe('login', () => {
  it('does not reveal that a deactivated account exists without the right password', async () => {
    await User.updateOne({ _id: a.student.id }, { isActive: false });

    const wrong = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.message).toBe('Invalid username or password');

    const right = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: PASSWORD });
    expect(right.status).toBe(403);
  });

  it('locks a username after 5 failed attempts, even from different IPs', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', freshIp())
        .send({ username: a.student.username, password: `guess-${i}` });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: PASSWORD });
    expect(blocked.status).toBe(429);

    // Other accounts are unaffected.
    const other = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.primaryAdmin.username, password: PASSWORD });
    expect(other.status).toBe(200);
  });

  it('successful logins do not count toward the username limit', async () => {
    const ip = freshIp();
    for (let i = 0; i < 7; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({ username: a.menuAdmin.username, password: PASSWORD });
      expect(res.status).toBe(200);
    }
  });

  it('a shared network is limited by failed logins and renewals only', async () => {
    const ip = freshIp();
    const post = (path: string, body: object) => request(app).post(`/api/auth/${path}`).set('X-Forwarded-For', ip).send(body);
    const signIn = () => post('login', { username: a.student.username, password: PASSWORD });

    // No password, so these fail without a slow password check.
    for (let i = 0; i < 299; i++) expect((await post('login', { username: `nobody${i}` })).status).toBe(400);
    for (let i = 0; i < 3; i++) expect((await signIn()).status).toBe(200);
    await post('login', { username: 'nobody299' });
    expect((await signIn()).status).toBe(429);

    for (let i = 0; i < 299; i++) expect((await post('refresh', { refreshToken: 'bad' })).status).toBe(401);
    for (let i = 0; i < 3; i++) {
      expect((await post('refresh', { refreshToken: await issueRefreshToken(a.student.id) })).status).toBe(200);
    }
  });

  it('limits hostel registration per IP', async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      // Missing fields, so nothing is created; we only care about the limiter.
      const res = await request(app).post('/api/auth/admin/register').set('X-Forwarded-For', ip).send({});
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([400, 400, 400, 400, 400]);
    expect(statuses[5]).toBe(429);
  });
});

describe('resetting a forgotten password', () => {
  const reset = (admin: keyof SeededHostel, userId: string) =>
    request(app).post(`/api/admin/users/${userId}/reset-password`).set(bearer(a[admin] as any));
  const login = (password: string) =>
    request(app).post('/api/auth/login').set('X-Forwarded-For', freshIp()).send({ username: a.student.username, password });

  it('gives a temporary password that must be changed, and ends the old password, sessions and lock', async () => {
    await issueRefreshToken(a.student.id);
    for (let i = 0; i < 5; i++) await login('forgotten');

    const res = await reset('usersAdmin', a.student.id);
    expect(res.status).toBe(200);
    expect(await refreshTokenCount(a.student.id)).toBe(0);

    expect((await login(PASSWORD)).status).toBe(401);
    const back = await login(res.body.temporaryPassword);
    expect(back.status).toBe(200);
    expect(back.body.user.mustChangePassword).toBe(true);
  });

  it('only the primary admin can reset another admin, and nobody can reset the primary admin', async () => {
    expect((await reset('usersAdmin', a.menuAdmin.id)).status).toBe(403);
    expect((await reset('usersAdmin', a.primaryAdmin.id)).status).toBe(403);
    expect((await reset('primaryAdmin', a.primaryAdmin.id)).status).toBe(403);
    expect((await reset('primaryAdmin', a.menuAdmin.id)).status).toBe(200);
  });
});

describe('changing your password', () => {
  it('requires the current password', async () => {
    const res = await request(app)
      .put('/api/users/profile')
      .set(bearer(a.student))
      .send({ password: 'a-brand-new-password' });
    expect(res.status).toBe(400);

    const login = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: PASSWORD });
    expect(login.status).toBe(200);
  });

  it('rejects a wrong current password', async () => {
    const res = await request(app)
      .put('/api/users/profile')
      .set(bearer(a.student))
      .send({ currentPassword: 'not-it', password: 'a-brand-new-password' });
    // 400, not 401: the frontend treats 401 as an expired session.
    expect(res.status).toBe(400);
  });

  it('with the right current password, changes it and signs out other sessions', async () => {
    const oldRefresh = await issueRefreshToken(a.student.id);
    const before = (await User.findById(a.student.id))!.passwordChangedAt!;

    const res = await request(app)
      .put('/api/users/profile')
      .set(bearer(a.student))
      .send({ currentPassword: PASSWORD, password: 'a-brand-new-password' });
    expect(res.status).toBe(200);
    expect(res.body.tokens.accessToken).toBeTruthy();
    expect(res.body.tokens.refreshToken).toBeTruthy();

    // The old session's refresh token no longer works...
    const refreshOld = await request(app).post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(refreshOld.status).toBe(401);
    // ...but the device that changed the password got a working one.
    const refreshNew = await request(app).post('/api/auth/refresh').send({ refreshToken: res.body.tokens.refreshToken });
    expect(refreshNew.status).toBe(200);

    const after = (await User.findById(a.student.id))!.passwordChangedAt!;
    expect(after.getTime()).toBeGreaterThan(before.getTime());

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: PASSWORD });
    expect(oldLogin.status).toBe(401);
  });

  it('updating only the name needs no password', async () => {
    const res = await request(app).put('/api/users/profile').set(bearer(a.student)).send({ name: 'New Name' });
    expect(res.status).toBe(200);
    expect(res.body.tokens).toBeUndefined();
  });
});

describe('a refresh token is not an access token', () => {
  const routes: ['get' | 'put', string][] = [
    ['get', '/api/users/me'],
    ['put', '/api/users/profile'],
    ['get', '/api/issues/my-issues'],
  ];

  it.each(routes)('%s %s refuses it, before and after logout', async (method, path) => {
    const refreshToken = await issueRefreshToken(a.student.id);
    const call = () => request(app)[method](path).set('Authorization', `Bearer ${refreshToken}`).send();
    expect((await call()).status).toBe(401);

    const logout = await request(app).post('/api/auth/logout').send({ refreshToken });
    expect(logout.status).toBe(200);
    expect((await call()).status).toBe(401);
  });

  it('refuses refresh tokens issued before tokens carried a type', async () => {
    const legacy = jwt.sign({ userId: a.student.id }, process.env.JWT_SECRET!, { expiresIn: '30d' });
    const res = await request(app).get('/api/users/me').set('Authorization', `Bearer ${legacy}`);
    expect(res.status).toBe(401);
  });

  it('an access token cannot be used to refresh', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: a.student.token });
    expect(res.status).toBe(401);
  });

  it('login, refresh and the refreshed access token still work', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: PASSWORD });
    const refreshed = await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    const me = await request(app).get('/api/users/me').set('Authorization', `Bearer ${refreshed.body.tokens.accessToken}`);
    expect(me.status).toBe(200);
  });
});

describe('deactivating a user', () => {
  it('revokes their refresh tokens', async () => {
    const refreshToken = await issueRefreshToken(a.student.id);
    expect(await refreshTokenCount(a.student.id)).toBe(1);

    const res = await request(app)
      .patch(`/api/admin/users/${a.student.id}/deactivate`)
      .set(bearer(a.usersAdmin));
    expect(res.status).toBe(200);
    expect(await refreshTokenCount(a.student.id)).toBe(0);

    const refresh = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refresh.status).toBe(401);
  });
});

describe('first-login password change, end to end', () => {
  it('a student on the shared default cannot use the app until they change it', async () => {
    await User.updateOne({ _id: a.student.id }, { passwordHash: await bcrypt.hash('welcome-to-hostel', 4) });

    const login = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', freshIp())
      .send({ username: a.student.username, password: 'welcome-to-hostel' });
    expect(login.status).toBe(200);
    const token = login.body.accessToken;

    const blocked = await request(app).get('/api/student/votes').set('Authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'welcome-to-hostel', newPassword: 'my-own-secret-pw' });
    expect(changed.status).toBe(200);

    const allowed = await request(app).get('/api/student/votes').set('Authorization', `Bearer ${changed.body.accessToken}`);
    expect(allowed.status).toBe(200);
  });
});
