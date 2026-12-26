import mongoose from 'mongoose';
import { MessMenu } from '../models/MessMenu';
import { StudentVote } from '../models/StudentVote';

class MenuNoLongerDraftError extends Error {}

/**
 * Makes a draft the hostel's live menu.
 *
 * In one transaction: archive the hostel's current PUBLISHED menu (closing its
 * effectiveTo), publish the chosen draft (opening its effectiveFrom), and
 * archive the other drafts. A partial unique index on MessMenu guarantees a
 * hostel never has two PUBLISHED menus. Then clears the students' requests for
 * a new menu.
 *
 * Resolves to false, and changes nothing, if the menu is no longer a draft.
 */
export async function publishDraft(hostelId: string, menuId: string): Promise<boolean> {
  const now = new Date();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await MessMenu.updateMany(
        { hostelId, status: 'PUBLISHED' },
        { $set: { status: 'ARCHIVED', effectiveTo: now } },
        { session }
      );

      const published = await MessMenu.updateOne(
        { _id: menuId, hostelId, status: 'DRAFT' },
        { $set: { status: 'PUBLISHED', publishedAt: now, effectiveFrom: now, effectiveTo: null } },
        { session }
      );
      if (published.modifiedCount !== 1) throw new MenuNoLongerDraftError();

      await MessMenu.updateMany(
        { hostelId, status: 'DRAFT', _id: { $ne: menuId } },
        { $set: { status: 'ARCHIVED' } },
        { session }
      );
    });
  } catch (err) {
    if (err instanceof MenuNoLongerDraftError) return false;
    throw err;
  } finally {
    await session.endSession();
  }

  await StudentVote.updateMany({ hostelId }, { $set: { wantsNewMenu: false } });
  return true;
}
