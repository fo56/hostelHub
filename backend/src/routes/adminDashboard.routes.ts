import express from 'express';
import { getDashboardStats } from '../controllers/adminDashboard.controller';

const router = express.Router();

// GET /api/admin/dashboard
router.get('/', getDashboardStats);

export default router;
