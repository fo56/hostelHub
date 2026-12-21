/**
 * Access-token authentication middleware.
 *
 * Responsibility: verify the Bearer JWT, attach `req.user`, and hold accounts
 * that still have to replace their admin-issued password.
 *
 * Boundaries: does not check roles or permissions (see requireRole /
 * requirePermission) and does not touch the database.
 */
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

interface JwtPayload {
  userId: string;
  role: 'STUDENT' | 'ADMIN';
  hostelId: string;
  email: string;
  mustChangePassword?: boolean;
}

/** Error code the frontend keys on to show the change-password screen. */
export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED';

/**
 * Build the middleware.
 *
 * @param allowPendingPasswordChange  When false (the default), a token whose
 *   `mustChangePassword` claim is true is rejected with 403. Only the routes a
 *   user needs to get through the forced change pass true.
 *
 * NOTE: `mustChangePassword` is a cached copy of `User.mustChangePassword`,
 * written into the token at login/refresh/change-password. It can lag the DB
 * by at most the access-token lifetime (15 min); the change-password endpoint
 * issues fresh tokens so the user is not held after a successful change.
 */
const buildVerifyToken = (allowPendingPasswordChange: boolean) =>
  (req: Request, res: Response, next: NextFunction) => {
    let decoded: JwtPayload;
    try {
      const authHeader = req.headers.authorization;

      if (!authHeader?.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Authorization token missing' });
      }

      const token = authHeader.split(' ')[1];
      decoded = jwt.verify(token, process.env.JWT_SECRET as string) as JwtPayload;
    } catch (error) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }

    req.user = {
      _id: decoded.userId as any,
      role: decoded.role,
      hostelId: decoded.hostelId as any,
      mustChangePassword: decoded.mustChangePassword === true,
    };

    if (req.user.mustChangePassword && !allowPendingPasswordChange) {
      return res.status(403).json({
        message: 'You must change your password before continuing',
        code: PASSWORD_CHANGE_REQUIRED,
      });
    }

    next();
  };

/** Standard guard for every authenticated route. */
export const verifyToken = buildVerifyToken(false);

/** Guard for the few routes a user must reach while a password change is pending. */
export const verifyTokenAllowPasswordChange = buildVerifyToken(true);
