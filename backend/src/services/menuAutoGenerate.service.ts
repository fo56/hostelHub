import { StudentVote } from '../models/StudentVote';
import { User } from '../models/User';
import * as ComputationService from './menuComputation.service';
import * as BuilderService from './menuBuilder.service';
import { publishDraft } from './menuPublish.service';
import { logger } from '../utils/logger';

/** Hostels whose automatic menu is being built right now, in this process. */
const running = new Set<string>();

/**
 * Builds a new menu and makes it the live one when at least half of the
 * hostel's active students have asked for it. If anything fails, the current
 * menu stays live.
 *
 * Called after a vote is saved, but not awaited by the request, so the
 * student isn't kept waiting while the solver runs. The threshold counts
 * active students, not voters: with voters, one student who voted and asked
 * for a new menu was 100% and triggered a rebuild alone. A hostel only ever
 * has one build running at a time.
 *
 * Resolves to true if a new menu went live.
 */
export async function maybeAutoGenerateMenu(hostelId: string): Promise<boolean> {
  if (running.has(hostelId)) return false;
  running.add(hostelId);
  try {
    const activeStudents = (await User.find({ hostelId, role: 'STUDENT', isActive: true }).select('_id').lean()).map((s) => s._id);
    const wantNewMenu = await StudentVote.countDocuments({ hostelId, userId: { $in: activeStudents }, wantsNewMenu: true });
    if (activeStudents.length === 0 || wantNewMenu / activeStudents.length < 0.5) return false;

    // Clear the requests first, so votes saved during the build don't start another.
    await StudentVote.updateMany({ hostelId }, { $set: { wantsNewMenu: false } });
    await ComputationService.computeMenuRecommendations(hostelId);
    const menu = await BuilderService.buildMessMenu(hostelId, 'Standard', 'AUTO');
    // Nobody checks this menu first, so an empty one must not replace the live one.
    if (!menu.meals.some((meal) => meal.slots.some((slot) => slot.rotatingItems.length > 0))) {
      throw new Error('The new menu has no dishes');
    }
    return await publishDraft(hostelId, menu.id);
  } catch (err) {
    logger.error('MENU', `Automatic menu generation failed for hostel ${hostelId}`, err);
    return false;
  } finally {
    running.delete(hostelId);
  }
}
