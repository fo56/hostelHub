import { Request, Response } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { Hostel } from '../models/Hostel';
import { Dish } from '../models/Dish';
import { ActivityLog } from '../models/ActivityLog';
import { User } from '../models/User';
import { Issue } from '../models/Issue';
import { MessMenu } from '../models/MessMenu';
import { StudentVote } from '../models/StudentVote';
import { MealReview } from '../models/MealReview';
import { MenuRecommendation } from '../models/MenuRecommendation';
import { RefreshToken } from '../models/RefreshToken';
import { parseMenuConstraints } from '../services/menuConstraintParser.service';
import { cleanConstraints, validateConstraints } from '../services/menuConstraintValidator.service';
import { issueCategoriesOf } from '../utils/issueCategories';

export const getSettings = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const hostel = await Hostel.findById(hostelId).select('mealPlan issueCategories menuConstraints menuConstraintsText defaultPassword defaultResolverNote');
    
    if (!hostel) return res.status(404).json({ message: 'Hostel not found' });

    return res.status(200).json({
      mealPlan: hostel.mealPlan,
      issueCategories: issueCategoriesOf(hostel),
      menuConstraints: hostel.menuConstraints || [],
      menuConstraintsText: hostel.menuConstraintsText || '',
      defaultPassword: hostel.defaultPassword || '',
      defaultResolverNote: hostel.defaultResolverNote || ''
    });
};

/**
 * The few settings the Dishes and Issues pages need. Open to every admin, so
 * it must never include the default password or anything else from Settings.
 */
export const getSettingsOptions = async (req: Request, res: Response) => {
    const hostel = await Hostel.findById(req.user!.hostelId).select('mealPlan defaultResolverNote');
    if (!hostel) return res.status(404).json({ message: 'Hostel not found' });

    return res.status(200).json({
      mealPlan: hostel.mealPlan,
      defaultResolverNote: hostel.defaultResolverNote || ''
    });
};

type MealPlanInput = Array<{ mealName: string; categories: Array<{ categoryName: string }> }>;

const isMealPlan = (v: unknown): v is MealPlanInput =>
  Array.isArray(v) &&
  v.every((m) =>
    m && typeof m.mealName === 'string' &&
    Array.isArray(m.categories) &&
    m.categories.every((c: any) => c && typeof c.categoryName === 'string' && c.categoryName.trim())
  );

const isIssueCategories = (v: unknown) =>
  Array.isArray(v) && v.every((c) => c && typeof c.name === 'string' && c.name.trim());

export const updateSettings = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const { issueCategories, defaultPassword, defaultResolverNote, categoryReassignments } = req.body ?? {};
    const mealPlan: MealPlanInput | undefined = req.body?.mealPlan;

    // A missing or malformed field must never be read as "delete everything in it".
    if (mealPlan !== undefined && !isMealPlan(mealPlan)) {
      return res.status(400).json({ message: 'mealPlan must be a list of meals, each with a list of categories' });
    }
    if (issueCategories !== undefined && !isIssueCategories(issueCategories)) {
      return res.status(400).json({ message: 'issueCategories must be a list of named categories' });
    }
    if (categoryReassignments !== undefined && !Array.isArray(categoryReassignments)) {
      return res.status(400).json({ message: 'categoryReassignments must be a list' });
    }
    if (defaultPassword !== undefined && (typeof defaultPassword !== 'string' || !defaultPassword.trim())) {
      return res.status(400).json({ message: 'Default password cannot be empty' });
    }
    if (defaultResolverNote !== undefined && typeof defaultResolverNote !== 'string') {
      return res.status(400).json({ message: 'Default closure remark must be text' });
    }

    const hostel = await Hostel.findById(hostelId);
    if (!hostel) return res.status(404).json({ message: 'Hostel not found' });

    if (mealPlan) {
      // The settings page can remove a category but never a whole meal, so a
      // meal missing from the payload is a bad request, not a delete.
      const missingMeal = hostel.mealPlan.find((old) => !mealPlan.some((m) => m.mealName === old.mealName));
      if (missingMeal) {
        return res.status(400).json({ message: `mealPlan is missing the meal "${missingMeal.mealName}"` });
      }

      for (const oldMeal of hostel.mealPlan) {
        const newMeal = mealPlan.find((m) => m.mealName === oldMeal.mealName)!;
        for (const oldCat of oldMeal.categories) {
          if (newMeal.categories.some((c) => c.categoryName === oldCat.categoryName)) continue;

          // The category was removed. Move its dishes if the admin chose a
          // replacement category; otherwise deactivate them. Dishes are never
          // hard-deleted here, so their reviews and votes are kept.
          const move = (categoryReassignments ?? []).find((r: any) =>
            r && r.mealName === oldMeal.mealName && r.oldCategory === oldCat.categoryName &&
            newMeal.categories.some((c) => c.categoryName === r.newCategory)
          );
          const filter = { hostelId, mealType: oldMeal.mealName, category: oldCat.categoryName };
          if (move) {
            await Dish.updateMany(filter, { $set: { category: move.newCategory } });
          } else {
            await Dish.updateMany(filter, { $set: { status: 'INACTIVE' } });
          }
        }
      }
      hostel.set('mealPlan', mealPlan);
    }

    if (issueCategories) hostel.set('issueCategories', issueCategories);
    if (defaultPassword !== undefined) hostel.defaultPassword = defaultPassword;
    if (defaultResolverNote !== undefined) hostel.defaultResolverNote = defaultResolverNote.trim();

    await hostel.save();

    return res.status(200).json({ 
      message: 'Settings updated successfully',
      mealPlan: hostel.mealPlan,
      issueCategories: hostel.issueCategories,
      defaultResolverNote: hostel.defaultResolverNote
    });
};

export const previewMenuConstraints = async (req: Request, res: Response) => {
    const { text } = req.body;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ message: 'text is required' });
    }

    const dishes = await Dish.find({ hostelId: req.user!.hostelId, status: 'ACTIVE' })
      .select('_id name mealType category tags')
      .lean();
    const catalog = dishes.map(d => ({ id: d._id.toString(), name: d.name, mealType: d.mealType, category: d.category, tags: d.tags }));

    const { rules: parsedRules, preview } = await parseMenuConstraints(text, catalog);
    const rules = cleanConstraints(parsedRules);
    const validDishIds = new Set(catalog.map(d => d.id));
    const { valid, errors } = validateConstraints(rules, validDishIds);

    const constraints = rules; // Map rules to constraints for backwards compatibility

    if (!valid) {
      return res.status(422).json({ message: 'Could not produce a consistent rule set', errors, constraints, preview });
    }

    return res.json({ constraints, preview });
};

export const confirmMenuConstraints = async (req: Request, res: Response) => {
    const { text = '', constraints } = req.body ?? {};
    if (!Array.isArray(constraints)) {
      return res.status(400).json({ message: 'constraints array is required' });
    }
    if (typeof text !== 'string') return res.status(400).json({ message: 'The rules text must be plain text' });

    // The preview checked these rules, but nothing forces a request to come from the preview.
    const rules = cleanConstraints(constraints);
    const dishes = await Dish.find({ hostelId: req.user!.hostelId, status: 'ACTIVE' }).select('_id').lean();
    const { valid, errors } = validateConstraints(rules, new Set(dishes.map((d) => d._id.toString())));
    if (!valid) {
      return res.status(400).json({ message: `These rules were not saved. ${errors.join(' ')}`, errors });
    }

    await Hostel.updateOne(
      { _id: req.user!.hostelId },
      { menuConstraintsText: text, menuConstraints: rules as any, menuConstraintsUpdatedAt: new Date() }
    );

    await ActivityLog.create({
      hostelId: req.user!.hostelId,
      userId: req.user!._id,
      action: 'Updated menu constraints',
    });

    return res.json({ message: 'Saved' });
};

export const deleteHostel = async (req: Request, res: Response) => {
    const hostelId = req.user!.hostelId;
    const { password } = req.body ?? {};

    // Only the primary admin can delete the hostel, and only after entering
    // their password again.
    const admin = await User.findOne({ _id: req.user!._id, hostelId }).select('isPrimaryAdmin passwordHash');
    if (!admin?.isPrimaryAdmin) {
      return res.status(403).json({ message: 'Only the primary admin can delete the hostel' });
    }
    if (typeof password !== 'string' || !(await bcrypt.compare(password, admin.passwordHash || ''))) {
      // 400, not 401: the client treats 401 as an expired session.
      return res.status(400).json({ message: 'Password is incorrect' });
    }

    const users = await User.find({ hostelId }).select('_id');
    const userIds = users.map(u => u._id);

    // All or nothing, so a failure can't leave a half-deleted hostel.
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await RefreshToken.deleteMany({ userId: { $in: userIds } }, { session });
        await User.deleteMany({ hostelId }, { session });
        await Issue.deleteMany({ hostelId }, { session });
        await MessMenu.deleteMany({ hostelId }, { session });
        await StudentVote.deleteMany({ hostelId }, { session });
        await MealReview.deleteMany({ hostelId }, { session });
        await MenuRecommendation.deleteMany({ hostelId }, { session });
        await ActivityLog.deleteMany({ hostelId }, { session });
        await Dish.deleteMany({ hostelId }, { session });
        await Hostel.deleteOne({ _id: hostelId }, { session });
      });
    } finally {
      await session.endSession();
    }

    return res.status(200).json({ message: 'Hostel deleted' });
};
