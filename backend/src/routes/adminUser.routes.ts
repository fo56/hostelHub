import { Router } from 'express';
import {
  createUser,
  bulkCreateUsers,
  getUsers,
  getUser,
  deactivateUser,
  reactivateUser,
  deleteUser,
  updateUser,
} from '../controllers/adminUser.controller';
import { requirePermission } from '../middlewares/requirePermission.middleware';

const router = Router();

// app.ts already requires a signed-in admin; every route here also needs MANAGE_USERS.
router.use(requirePermission('MANAGE_USERS'));

// Create user
router.post('/', createUser);

// Bulk create users
router.post('/bulk', bulkCreateUsers);

// Get all users
router.get('/', getUsers);

// Get single user
router.get('/:userId', getUser);

// Update user
router.put('/:userId', updateUser);

// Deactivate user
router.patch('/:userId/deactivate', deactivateUser);

// Reactivate user
router.patch('/:userId/reactivate', reactivateUser);

// Delete user
router.delete('/:userId', deleteUser);

export default router;
