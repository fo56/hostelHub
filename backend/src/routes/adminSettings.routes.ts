import express from 'express';
import { getSettings, updateSettings, previewMenuConstraints, confirmMenuConstraints, deleteHostel } from '../controllers/adminSettings.controller';
import { requirePermission } from '../middlewares/requirePermission.middleware';

const router = express.Router();

router.get('/', requirePermission('MANAGE_SETTINGS'), getSettings);
router.put('/', requirePermission('MANAGE_SETTINGS'), updateSettings);
router.post('/menu-constraints/preview', requirePermission('MANAGE_SETTINGS'), previewMenuConstraints);
router.post('/menu-constraints/confirm', requirePermission('MANAGE_SETTINGS'), confirmMenuConstraints);
router.delete('/hostel', requirePermission('MANAGE_SETTINGS'), deleteHostel);

export default router;
