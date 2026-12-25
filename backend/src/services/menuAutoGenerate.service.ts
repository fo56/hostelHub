import { StudentVote } from '../models/StudentVote';
import { User } from '../models/User';
import * as ComputationService from './menuComputation.service';
import * as BuilderService from './menuBuilder.service';
import { logger } from '../utils/logger';

/** Hostels whose automatic draft is being built right now, in this process. */
const running = new Set<string>();

/**
 * Builds a new draft menu when at least half of the hostel's active students
 * have asked for one.
 *
 * Called after a vote is saved, but not awaited by the request, so the
 * student isn't kept waiting while the solver runs. The threshold counts
 * active students, not voters: with voters, one student who voted and asked
 * for a new menu was 100% and triggered a rebuild alone. A hostel only ever
 * has one build running at a time.
 *
 * Resolves to true if a draft was built.
 */
export async function maybeAutoGenerateMenu(hostelId: string): Promise<boolean> {
  if (running.has(hostelId)) return false;
  running.add(hostelId);
  try {
    const [activeStudents, wantNewMenu] = await Promise.all([
      User.countDocuments({ hostelId, role: 'STUDENT', isActive: true }),
      StudentVote.countDocuments({ hostelId, wantsNewMenu: true }),
    ]);
    if (activeStudents === 0 || wantNewMenu / activeStudents < 0.5) return false;

    // Clear the requests first, so votes saved during the build don't start another.
    await StudentVote.updateMany({ hostelId }, { $set: { wantsNewMenu: false } });
    await ComputationService.computeMenuRecommendations(hostelId);
    await BuilderService.buildMessMenu(hostelId, 'Standard', 'AUTO');
    return true;
  } catch (err) {
    logger.error('MENU', `Automatic menu generation failed for hostel ${hostelId}`, err);
    return false;
  } finally {
    running.delete(hostelId);
  }
}
