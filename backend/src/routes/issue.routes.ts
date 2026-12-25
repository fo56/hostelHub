import { Router } from 'express';
import { requireRole } from '../middlewares/requireRole.middleware';
import { requirePermission } from '../middlewares/requirePermission.middleware';
import {
  createIssue,
  getAllIssues,
  exportIssuesPdf,
  getMyIssues,
  updateIssueStatus,
  deleteIssue,
  getIssueCategories
} from '../controllers/issue.controller';

const router = Router();

// Student routes - IMPORTANT: static routes must come before parameterized routes
router.post('/', createIssue); // Student creates issue
router.get('/my-issues', getMyIssues); // Student views their issues
router.get('/categories', getIssueCategories); // Get active issue categories

// Admin routes
router.get('/admin/all', requireRole('ADMIN'), requirePermission('MANAGE_ISSUES'), getAllIssues); // Admin views all issues
router.get('/admin/export.pdf', requireRole('ADMIN'), requirePermission('MANAGE_ISSUES'), exportIssuesPdf); // Admin exports issues

router.patch('/:issueId/status', requireRole('ADMIN'), requirePermission('MANAGE_ISSUES'), updateIssueStatus); // Update issue status (admin only)
router.delete('/:issueId', requireRole('ADMIN'), requirePermission('MANAGE_ISSUES'), deleteIssue); // Delete issue

export default router;
