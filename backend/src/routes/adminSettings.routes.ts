import express from 'express';
import { getSettings, getSettingsOptions, updateSettings, previewMenuConstraints, confirmMenuConstraints, deleteHostel } from '../controllers/adminSettings.controller';
import { requirePermission } from '../middlewares/requirePermission.middleware';

const router = express.Router();

router.get('/', requirePermission('MANAGE_SETTINGS'), getSettings);
// Every admin: the Dishes and Issues pages need these without MANAGE_SETTINGS.
router.get('/options', getSettingsOptions);
router.put('/', requirePermission('MANAGE_SETTINGS'), updateSettings);
router.post('/menu-constraints/preview', requirePermission('MANAGE_SETTINGS'), previewMenuConstraints);
router.post('/menu-constraints/confirm', requirePermission('MANAGE_SETTINGS'), confirmMenuConstraints);
router.delete('/hostel', requirePermission('MANAGE_SETTINGS'), deleteHostel);

export default router;
