import { logger } from '../utils/logger';
import { Request, Response } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { MessMenu } from '../models/MessMenu';
import { Dish } from '../models/Dish';
import { StudentVote } from '../models/StudentVote';
import { User } from '../models/User';
import { ActivityLog } from '../models/ActivityLog';
import * as ComputationService from '../services/menuComputation.service';
import * as BuilderService from '../services/menuBuilder.service';

/**
 * ADMIN: GET LIVE VOTING STATS
 */
export const getVotingStats = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const totalVoters = await StudentVote.countDocuments({ hostelId });
    const totalStudents = await User.countDocuments({ hostelId, role: 'STUDENT' });
    const requestsNewMenu = await StudentVote.countDocuments({ hostelId, wantsNewMenu: true });

    return res.status(200).json({
      totalVoters,
      totalStudents,
      requestsNewMenu
    });
};

/**
 * ADMIN: GENERATE FINAL MENU DIRECTLY
 */
export const generateFinalMenu = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;

    // Compute recommendations based on active student preference pool
    await MessMenu.deleteMany({ hostelId, status: 'DRAFT' });
    await ComputationService.computeMenuRecommendations(hostelId.toString());

    // Build multiple menu variants (saved as draft by default)
    const menuStandard = await BuilderService.buildMessMenu(hostelId.toString(), 'Standard', 'MANUAL');
    const menuLowRep = await BuilderService.buildMessMenu(hostelId.toString(), 'Low Repetition', 'MANUAL');


    await ActivityLog.create({
      hostelId,
      userId: req.user!._id,
      action: `GENERATED_MENU_VARIANTS`,
    });

    return res.status(200).json({
      message: 'Mess menu variants generated successfully',
      menuIds: [menuStandard._id, menuLowRep._id]
    });
};

/**
 * ADMIN: GET MENU PREVIEW
 */
export const getMenuPreview = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const draftMenus = await MessMenu.find({ hostelId, status: 'DRAFT' })
      .sort({ createdAt: -1 })
      .populate('meals.slots.fixedItems')
      .populate('meals.slots.rotatingItems.item');

    if (draftMenus && draftMenus.length > 0) {
      return res.status(200).json(draftMenus);
    }

    const latestMenu = await MessMenu.findOne({ hostelId })
      .sort({ createdAt: -1 })
      .populate('meals.slots.fixedItems')
      .populate('meals.slots.rotatingItems.item');

    if (!latestMenu) {
      return res.status(200).json(null);
    }

    return res.status(200).json([latestMenu]);
};

/**
 * ADMIN: UPDATE MENU (Save Edits)
 *
 * Edits only the menu the admin chose (menuId), only in their hostel, and only
 * while it is a DRAFT. Every dish in the payload must be an ACTIVE dish of
 * this hostel.
 */
export const updateMenu = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const { menuId, meals } = req.body ?? {};

    if (!isValidObjectId(menuId)) return res.status(400).json({ message: 'A valid menuId is required' });

    const parsed = parseMeals(meals);
    if (!parsed.ok) return res.status(400).json({ message: parsed.message });

    const menu = await MessMenu.findOne({ _id: menuId, hostelId });
    if (!menu) return res.status(404).json({ message: 'Menu not found' });
    if (menu.status !== 'DRAFT') {
      return res.status(409).json({ message: 'Only draft menus can be edited' });
    }

    const dishIds = [...parsed.dishIds];
    const validCount = await Dish.countDocuments({ _id: { $in: dishIds }, hostelId, status: 'ACTIVE' });
    if (validCount !== dishIds.length) {
      return res.status(400).json({ message: 'Menu contains dishes that are not active in this hostel' });
    }

    menu.set('meals', parsed.meals);
    await menu.save();

    await ActivityLog.create({
      hostelId,
      userId: req.user!._id,
      action: `UPDATED_MENU:${menu.variantLabel || 'Current'}`,
    });

    return res.status(200).json({ message: 'Menu updated successfully' });
};

export const getMenuHistory = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const history = await MessMenu.find({ hostelId, status: { $in: ['PUBLISHED', 'ARCHIVED'] } })
      .sort({ createdAt: -1 })
      .populate('meals.slots.fixedItems')
      .populate('meals.slots.rotatingItems.item');
    return res.status(200).json(history);
};

export const deleteMenu = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const { menuId } = req.params;
    if (!isValidObjectId(menuId)) return res.status(400).json({ message: 'Invalid menu ID' });

    const menu = await MessMenu.findOne({ _id: menuId, hostelId }).select('status');
    if (!menu) return res.status(404).json({ message: 'Menu not found' });
    if (menu.status === 'PUBLISHED') {
      return res.status(409).json({ message: 'The published menu cannot be deleted. Publish another menu first.' });
    }

    const result = await MessMenu.deleteOne({ _id: menuId, hostelId, status: { $ne: 'PUBLISHED' } });
    if (result.deletedCount === 0) return res.status(404).json({ message: 'Menu not found' });

    await ActivityLog.create({
      hostelId,
      userId: req.user!._id,
      action: `DELETED_MENU:${menuId}`,
    });
    return res.status(200).json({ message: 'Menu deleted' });
};

/**
 * ADMIN: PUBLISH MENU
 *
 * In one transaction: archive the hostel's current PUBLISHED menu (closing its
 * effectiveTo), publish the chosen draft (opening its effectiveFrom), and
 * archive the other drafts. A partial unique index on MessMenu guarantees a
 * hostel never has two PUBLISHED menus.
 */
export const publishMenu = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const { menuId } = req.body ?? {};
    if (!isValidObjectId(menuId)) return res.status(400).json({ message: 'A valid menuId is required' });

    const menu = await MessMenu.findOne({ _id: menuId, hostelId });
    if (!menu) return res.status(404).json({ message: 'No menu found' });
    if (menu.status !== 'DRAFT') {
      return res.status(409).json({ message: 'Only draft menus can be published' });
    }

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
      if (err instanceof MenuNoLongerDraftError) {
        return res.status(409).json({ message: 'Only draft menus can be published' });
      }
      throw err;
    } finally {
      await session.endSession();
    }

    await StudentVote.updateMany({ hostelId }, { $set: { wantsNewMenu: false } });

    await ActivityLog.create({
      hostelId,
      userId: req.user!._id,
      action: `PUBLISHED_MENU:${menu.variantLabel || 'Current'}`,
    });

    return res.status(200).json({ message: 'Published' });
};

class MenuNoLongerDraftError extends Error {}

type ParsedMeals =
  | { ok: true; meals: Array<{ mealName: string; slots: unknown[] }>; dishIds: Set<string> }
  | { ok: false; message: string };

/**
 * Checks the shape of a meals payload and reduces every dish reference to its
 * ID. The admin UI sends populated dishes ({ _id, name, ... }), so both forms
 * are accepted.
 */
function parseMeals(meals: unknown): ParsedMeals {
  if (!Array.isArray(meals) || meals.length === 0) {
    return { ok: false, message: 'Meals payload is required' };
  }

  const dishIds = new Set<string>();
  const toDishId = (ref: unknown): string | null => {
    const id = ref && typeof ref === 'object' ? (ref as { _id?: unknown })._id : ref;
    const str = id == null ? '' : String(id);
    if (!isValidObjectId(str)) return null;
    dishIds.add(str);
    return str;
  };

  const out: Array<{ mealName: string; slots: unknown[] }> = [];
  for (const meal of meals) {
    if (!meal || typeof meal.mealName !== 'string' || !Array.isArray(meal.slots) || meal.slots.length > 7) {
      return { ok: false, message: 'Each meal needs a mealName and at most 7 day slots' };
    }

    const slots = [];
    for (const slot of meal.slots) {
      if (!slot || typeof slot !== 'object') return { ok: false, message: 'Invalid day slot' };
      if (slot.status !== undefined && slot.status !== 'SCHEDULED' && slot.status !== 'CLOSED') {
        return { ok: false, message: 'Invalid slot status' };
      }

      const fixedItems: string[] = [];
      for (const ref of slot.fixedItems ?? []) {
        const id = toDishId(ref);
        if (!id) return { ok: false, message: 'Invalid dish ID in menu' };
        fixedItems.push(id);
      }

      const rotatingItems: Array<{ category?: string; item: string }> = [];
      for (const ri of slot.rotatingItems ?? []) {
        const id = toDishId(ri?.item);
        if (!id) return { ok: false, message: 'Invalid dish ID in menu' };
        rotatingItems.push({ ...(typeof ri.category === 'string' && { category: ri.category }), item: id });
      }

      slots.push({
        ...(slot.status && { status: slot.status }),
        ...(slot.timing && { timing: slot.timing }),
        fixedItems,
        rotatingItems,
      });
    }
    out.push({ mealName: meal.mealName, slots });
  }

  return { ok: true, meals: out, dishIds };
}
