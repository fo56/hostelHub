/**
 * Access-token authentication middleware.
 *
 * Responsibility: verify the Bearer JWT, attach `req.user`, and hold accounts
 * that still have to replace their admin-issued password.
 *
 * Boundaries: does not check roles or permissions (see requireRole /
 * requirePermission). It does one indexed read per request to make sure the
 * account still exists and is active, so deactivating or deleting a user
 * locks them out at once instead of when their access token expires.
 */
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/User';

interface JwtPayload {
  type?: string;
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
  async (req: Request, res: Response, next: NextFunction) => {
    let decoded: JwtPayload;
    try {
      const authHeader = req.headers.authorization;

      if (!authHeader?.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Authorization token missing' });
      }

      const token = authHeader.split(' ')[1];
      decoded = jwt.verify(token, process.env.JWT_SECRET as string) as JwtPayload;
      // A refresh token is signed with the same secret but lives for 30 days and
      // carries no role or password-change claim, so it must not open any route.
      if (decoded.type !== 'access') {
        return res.status(401).json({ message: 'Invalid or expired token' });
      }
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

    const account = await User.findById(decoded.userId).select('isActive').lean();
    if (!account || account.isActive === false) {
      return res.status(401).json({ message: 'Account is inactive or no longer exists' });
    }

    next();
  };

/** Standard guard for every authenticated route. */
export const verifyToken = buildVerifyToken(false);

/** Guard for the few routes a user must reach while a password change is pending. */
export const verifyTokenAllowPasswordChange = buildVerifyToken(true);
