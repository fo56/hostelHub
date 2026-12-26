import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Request, Response, NextFunction } from 'express';
import { verifyToken, verifyTokenAllowPasswordChange, PASSWORD_CHANGE_REQUIRED } from '../middlewares/verifyToken.middleware';
import jwt from 'jsonwebtoken';

vi.mock('jsonwebtoken');

const { findById } = vi.hoisted(() => ({ findById: vi.fn() }));
vi.mock('../models/User', () => ({ User: { findById } }));
const accountIs = (account: unknown) =>
  findById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(account) }) });

describe('VerifyToken Middleware', () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: NextFunction;

  beforeEach(() => {
    req = {
      headers: {}
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };
    next = vi.fn();
    vi.clearAllMocks();
    process.env.JWT_SECRET = 'test-secret';
    accountIs({ isActive: true });
  });

  it('should return 401 if authorization header is missing', async () => {
    await verifyToken(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: 'Authorization token missing' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 if authorization header does not start with Bearer', async () => {
    req.headers!.authorization = 'Basic somedata';
    await verifyToken(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: 'Authorization token missing' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 if token is invalid or expired', async () => {
    req.headers!.authorization = 'Bearer invalidtoken';
    vi.mocked(jwt.verify).mockImplementation(() => {
      throw new Error('Invalid token');
    });

    await verifyToken(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: 'Invalid or expired token' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should set req.user and call next if token is valid', async () => {
    req.headers!.authorization = 'Bearer validtoken';
    const decoded = {
      type: 'access',
      userId: 'user123',
      role: 'STUDENT',
      hostelId: 'hostel123',
      email: 'student@example.com'
    };
    vi.mocked(jwt.verify).mockReturnValue(decoded as any);

    await verifyToken(req as Request, res as Response, next);

    expect(req.user).toBeDefined();
    expect(req.user?._id).toBe('user123');
    expect(req.user?.role).toBe('STUDENT');
    expect(req.user?.hostelId).toBe('hostel123');
    expect(next).toHaveBeenCalled();
  });
});

describe('VerifyToken Middleware - pending password change', () => {
  const makeRes = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = 'test-secret';
    vi.mocked(jwt.verify).mockReturnValue({
      type: 'access', userId: 'user123', role: 'STUDENT', hostelId: 'hostel123', mustChangePassword: true
    } as any);
    accountIs({ isActive: true });
  });

  it('blocks ordinary routes with 403 PASSWORD_CHANGE_REQUIRED', async () => {
    const req = { headers: { authorization: 'Bearer t' } } as Request;
    const res = makeRes();
    const next = vi.fn();

    await verifyToken(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: PASSWORD_CHANGE_REQUIRED }));
    expect(next).not.toHaveBeenCalled();
  });

  it('lets the change-password routes through', async () => {
    const req = { headers: { authorization: 'Bearer t' } } as Request;
    const next = vi.fn();

    await verifyTokenAllowPasswordChange(req, makeRes(), next);

    expect(next).toHaveBeenCalled();
    expect(req.user?.mustChangePassword).toBe(true);
  });

  it('treats tokens issued before the flag existed as not pending', async () => {
    vi.mocked(jwt.verify).mockReturnValue({ type: 'access', userId: 'u', role: 'STUDENT', hostelId: 'h' } as any);
    const req = { headers: { authorization: 'Bearer t' } } as Request;
    const next = vi.fn();

    await verifyToken(req, makeRes(), next);

    expect(next).toHaveBeenCalled();
  });
});

describe('VerifyToken Middleware - account status', () => {
  const makeRes = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = 'test-secret';
    vi.mocked(jwt.verify).mockReturnValue({ type: 'access', userId: 'user123', role: 'STUDENT', hostelId: 'hostel123' } as any);
  });

  it.each([
    ['deactivated', { isActive: false }],
    ['deleted', null],
  ])('rejects a valid token for a %s account', async (_label, account) => {
    accountIs(account);
    const req = { headers: { authorization: 'Bearer t' } } as Request;
    const res = makeRes();
    const next = vi.fn();

    await verifyToken(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
