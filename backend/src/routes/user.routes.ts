    import { Router } from 'express';
import { verifyToken, verifyTokenAllowPasswordChange } from '../middlewares/verifyToken.middleware';
import { getMe, updateProfile } from '../controllers/user.controller';

const router = Router();

// Current user's profile; allowed while a password change is pending so the app can load.
router.get('/me', verifyTokenAllowPasswordChange, getMe);
// Update own name, email or password.
router.put('/profile', verifyToken, updateProfile);

export default router;
