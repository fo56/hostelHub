// routes/student.routes.ts
import express from 'express';
import { getCurrentMessMenu, getServedDishesToday } from '../controllers/studentMenu.controller';
import { getStudentVotes, saveStudentVotes } from '../controllers/studentVote.controller';
import { getStudentStats } from '../controllers/studentStats.controller';

const router = express.Router();

router.get('/menu/today', getServedDishesToday);
router.get('/menu/current', getCurrentMessMenu);

// Continuous preference management routes
router.get('/votes', getStudentVotes);
router.post('/votes', saveStudentVotes);

router.get('/stats', getStudentStats);

export default router;