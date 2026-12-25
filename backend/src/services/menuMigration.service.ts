import { MessMenu } from '../models/MessMenu';

/**
 * Before the one-PUBLISHED-menu-per-hostel index existed, publishing left the
 * previous menu PUBLISHED too. Keep the most recently published menu in each
 * hostel and archive the rest, so the unique index can be built.
 *
 * Returns how many menus were archived. Safe to run more than once.
 */
export async function archiveDuplicatePublishedMenus(): Promise<number> {
  const groups = await MessMenu.aggregate<{ _id: unknown; ids: unknown[] }>([
    { $match: { status: 'PUBLISHED' } },
    { $sort: { publishedAt: -1, createdAt: -1 } },
    { $group: { _id: '$hostelId', ids: { $push: '$_id' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]);

  let archived = 0;
  const now = new Date();
  for (const { ids } of groups) {
    const [, ...older] = ids;
    const result = await MessMenu.updateMany(
      { _id: { $in: older }, status: 'PUBLISHED' },
      { $set: { status: 'ARCHIVED', effectiveTo: now } }
    );
    archived += result.modifiedCount;
  }
  return archived;
}
