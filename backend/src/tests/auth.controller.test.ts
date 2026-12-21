import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Request, Response } from 'express';
import { login, changePassword } from '../controllers/auth.controller';
import { User } from '../models/User';
import { Hostel } from '../models/Hostel';
import { generateRefreshToken, generateAccessToken, revokeAllRefreshTokens } from '../utils/jwt';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test_secret';

vi.mock('../models/User');
vi.mock('../models/Hostel');
vi.mock('../utils/jwt', () => ({
  generateRefreshToken: vi.fn(),
  generateAccessToken: vi.fn().mockReturnValue('mocked-token'),
  revokeAllRefreshTokens: vi.fn()
}));
vi.mock('bcrypt');
vi.mock('jsonwebtoken');

describe('Auth Controller - login', () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    req = {
      body: {}
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };
    vi.clearAllMocks();
    // Hostel.findById(...).select(...) resolves to a hostel with a shared default password.
    vi.mocked(Hostel.findById).mockReturnValue({
      select: vi.fn().mockResolvedValue({ defaultPassword: 'welcome123' })
    } as any);
  });

  it('should return 400 if username or password is not provided', async () => {
    req.body = { username: 'testuser' }; // Missing password
    await login(req as Request, res as Response);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Username and password are required' });
  });

  it('should return 400 for invalid credentials (user not found)', async () => {
    req.body = { username: 'testuser', password: 'password123' };
    vi.mocked(User.findOne).mockResolvedValue(null); // User not found

    await login(req as Request, res as Response);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: 'Invalid username or password' });
  });

  it('should return 400 for invalid credentials (wrong password)', async () => {
    req.body = { username: 'testuser', password: 'wrongpassword' };
    vi.mocked(User.findOne).mockResolvedValue({ _id: '64f1a2b3c4d5e6f7a8b9c0d2', username: 'testuser', password: 'hashedpassword' } as any);
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never); // Password doesn't match

    await login(req as Request, res as Response);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: 'Invalid username or password' });
  });

  it('should return 403 if user is inactive', async () => {
    req.body = { username: 'testuser', password: 'password123' };
    vi.mocked(User.findOne).mockResolvedValue({ _id: '64f1a2b3c4d5e6f7a8b9c0d2', username: 'testuser', password: 'hashedpassword', isActive: false } as any);
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never); // Password matches

    await login(req as Request, res as Response);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ message: 'Your account has been deactivated. Please contact your admin.' });
  });

  it('should return 200 and a token on successful login', async () => {
    req.body = { username: 'testuser', password: 'password123' };
    const mockUser = { 
      _id: '64f1a2b3c4d5e6f7a8b9c0d2', 
      username: 'testuser', 
      password: 'hashedpassword', 
      isActive: true, 
      role: 'STUDENT',
      name: 'Test User',
      hostelId: '64f1a2b3c4d5e6f7a8b9c0d1'
    };
    
    vi.mocked(User.findOne).mockResolvedValue(mockUser as any);
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
    vi.mocked(generateRefreshToken).mockResolvedValue('mocked-refresh-token');

    await login(req as Request, res as Response);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Login successful',
      accessToken: 'mocked-token',
      user: expect.objectContaining({ username: 'testuser' })
    }));
  });
});

describe('Auth Controller - login with the shared default password', () => {
  let res: Partial<Response>;

  beforeEach(() => {
    res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    vi.clearAllMocks();
    vi.mocked(Hostel.findById).mockReturnValue({
      select: vi.fn().mockResolvedValue({ defaultPassword: 'welcome123' })
    } as any);
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
    vi.mocked(generateRefreshToken).mockResolvedValue('mocked-refresh-token');
  });

  const makeUser = (overrides: Record<string, unknown> = {}) => ({
    _id: '64f1a2b3c4d5e6f7a8b9c0d2',
    username: '101.1@hostel',
    isActive: true,
    role: 'STUDENT',
    hostelId: '64f1a2b3c4d5e6f7a8b9c0d1',
    mustChangePassword: false,
    save: vi.fn(),
    ...overrides
  });

  it('flags an existing account that logs in with the hostel default', async () => {
    const user = makeUser();
    vi.mocked(User.findOne).mockResolvedValue(user as any);

    await login({ body: { username: '101.1@hostel', password: 'welcome123' } } as Request, res as Response);

    expect(user.mustChangePassword).toBe(true);
    expect(user.save).toHaveBeenCalled();
    expect(generateAccessToken).toHaveBeenCalledWith(expect.objectContaining({ mustChangePassword: true }));
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      user: expect.objectContaining({ mustChangePassword: true })
    }));
  });

  it('flags an account that logs in with the global fallback password', async () => {
    const user = makeUser();
    vi.mocked(User.findOne).mockResolvedValue(user as any);

    await login({ body: { username: '101.1@hostel', password: 'abcdefgh' } } as Request, res as Response);

    expect(user.mustChangePassword).toBe(true);
  });

  it('does not flag an account that logs in with its own password', async () => {
    const user = makeUser();
    vi.mocked(User.findOne).mockResolvedValue(user as any);

    await login({ body: { username: '101.1@hostel', password: 'my-own-secret' } } as Request, res as Response);

    expect(user.mustChangePassword).toBe(false);
    expect(user.save).not.toHaveBeenCalled();
    expect(generateAccessToken).toHaveBeenCalledWith(expect.objectContaining({ mustChangePassword: false }));
  });
});

describe('Auth Controller - changePassword', () => {
  let res: Partial<Response>;

  beforeEach(() => {
    res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    vi.clearAllMocks();
    vi.mocked(Hostel.findById).mockReturnValue({
      select: vi.fn().mockResolvedValue({ defaultPassword: 'welcome123' })
    } as any);
    vi.mocked(generateRefreshToken).mockResolvedValue('new-refresh-token');
    vi.mocked(bcrypt.hash).mockResolvedValue('new-hash' as never);
  });

  const makeUser = () => ({
    _id: { toString: () => 'u1' },
    username: '101.1@hostel',
    role: 'STUDENT',
    isActive: true,
    hostelId: { toString: () => 'h1' },
    passwordHash: 'old-hash',
    mustChangePassword: true,
    save: vi.fn()
  });

  const makeReq = (body: Record<string, unknown>) =>
    ({ body, user: { _id: 'u1', role: 'STUDENT', hostelId: 'h1', mustChangePassword: true } } as unknown as Request);

  it('returns 400 when a field is missing', async () => {
    await changePassword(makeReq({ newPassword: 'brand-new-pass' }), res as Response);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('returns 400 when the current password is wrong', async () => {
    vi.mocked(User.findById).mockResolvedValue(makeUser() as any);
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never);

    await changePassword(makeReq({ currentPassword: 'nope', newPassword: 'brand-new-pass' }), res as Response);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Current password is incorrect' });
  });

  it('rejects reusing the hostel default password', async () => {
    const user = makeUser();
    vi.mocked(User.findById).mockResolvedValue(user as any);
    // current password matches; new password is the default (so it is not compared further)
    vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never);

    await changePassword(makeReq({ currentPassword: 'welcome123', newPassword: 'welcome123' }), res as Response);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(user.save).not.toHaveBeenCalled();
    expect(user.mustChangePassword).toBe(true);
  });

  it('rejects a password shorter than 8 characters', async () => {
    vi.mocked(User.findById).mockResolvedValue(makeUser() as any);
    vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never);

    await changePassword(makeReq({ currentPassword: 'welcome123', newPassword: 'short' }), res as Response);

    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('clears the flag, signs out other devices and returns fresh tokens', async () => {
    const user = makeUser();
    vi.mocked(User.findById).mockResolvedValue(user as any);
    // 1st compare: current password is right. 2nd: new password differs from current.
    vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never).mockResolvedValueOnce(false as never);

    await changePassword(makeReq({ currentPassword: 'welcome123', newPassword: 'brand-new-pass' }), res as Response);

    expect(user.mustChangePassword).toBe(false);
    expect(user.passwordHash).toBe('new-hash');
    expect(user.save).toHaveBeenCalled();
    expect(revokeAllRefreshTokens).toHaveBeenCalledWith('u1');
    expect(generateAccessToken).toHaveBeenCalledWith(expect.objectContaining({ mustChangePassword: false }));
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      accessToken: 'mocked-token',
      refreshToken: 'new-refresh-token',
      user: expect.objectContaining({ mustChangePassword: false })
    }));
  });
});
