import { Router } from 'express';
import {
  createUser,
  getUsers,
  deactivateUser,
  reactivateUser,
  resetUserPassword,
  deleteUser,
  updateUser,
} from '../controllers/adminUser.controller';
import { bulkCreateUsers } from '../controllers/adminUserImport.controller';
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

// Update user
router.put('/:userId', updateUser);

// Deactivate user
router.patch('/:userId/deactivate', deactivateUser);

// Reactivate user
router.patch('/:userId/reactivate', reactivateUser);

// Reset a forgotten password
router.post('/:userId/reset-password', resetUserPassword);

// Delete user
router.delete('/:userId', deleteUser);

export default router;
