import { Router } from 'express';
import {
  registerAdmin,
  login,
  refresh,
  logout,
  changePassword
} from '../controllers/auth.controller';
import { verifyTokenAllowPasswordChange } from '../middlewares/verifyToken.middleware';

const router = Router();

// Public routes
router.post('/admin/register', registerAdmin);
router.post('/login', login);
router.post('/refresh', refresh);

// Protected routes (Logout should be accessible even if token is expired to clear cookies)
router.post('/logout', logout);

// Replace the current password; the only write a user can make while a first-login change is pending.
router.post('/change-password', verifyTokenAllowPasswordChange, changePassword);

export default router;
