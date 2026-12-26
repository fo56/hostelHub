import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { StudentVote } from '../models/StudentVote';
import { Dish } from '../models/Dish';
import { Hostel } from '../models/Hostel';
import { maybeAutoGenerateMenu } from '../services/menuAutoGenerate.service';

/**
 * GET voting dashboard data:
 * - All ACTIVE ROTATING dishes belonging to the student's hostel
 * - The student's current saved votes
 */
export const getStudentVotes = async (req: Request, res: Response) => {
    const userId = req.user?._id;
    const hostelId = req.user?.hostelId;

    if (!userId || !hostelId) {
      return res.status(400).json({ message: 'User authentication context missing' });
    }

    const hostel = await Hostel.findById(hostelId);
    if (!hostel) return res.status(404).json({ message: 'Hostel not found' });

    // 1. Fetch all ACTIVE ROTATING dishes for this hostel (Returns a flat Array)
    const availableDishes = await Dish.find({
      hostelId,
      status: 'ACTIVE',
      itemClass: 'ROTATING'
    })
      .select('_id name mealType category healthScore priceScore tags')
      .lean();

    // 2. Fetch student's existing vote record 
    const voteRecord = await StudentVote.findOne({ userId, hostelId })
      .populate('votes.dishes', '_id name mealType category healthScore priceScore')
      .lean();

    // Leave out dishes that can't be voted for any more. The page sends these
    // votes back when saving, and saveStudentVotes refuses such dishes.
    const availableIds = new Set(availableDishes.map((d) => d._id.toString()));
    const votes = (voteRecord?.votes || []).map((v) => ({
      ...v,
      dishes: v.dishes.filter((d) => availableIds.has(d._id.toString())),
    }));

    // 3. Fetch all INACTIVE/Rejected dishes
    const inactiveDishes = await Dish.find({
      hostelId,
      status: 'INACTIVE'
    })
      .select('_id name mealType category rejectionReason')
      .lean();

    return res.status(200).json({
      mealPlan: hostel.mealPlan,
      availableDishes,
      inactiveDishes,
      votes,
      wantsNewMenu: voteRecord?.wantsNewMenu || false
    });
};

/**
 * UPSERT student preferences (Save / Edit anytime)
 */
export const saveStudentVotes = async (req: Request, res: Response) => {
    const { votes, wantsNewMenu } = req.body; 
    const userId = req.user?._id;
    const hostelId = req.user?.hostelId;

    if (!userId || !hostelId) {
      return res.status(400).json({ message: 'User authentication context missing' });
    }

    if (!Array.isArray(votes)) {
      return res.status(400).json({ message: 'Invalid payload format, expected array of votes' });
    }

    // 2. Flatten all submitted dish IDs and check for valid ObjectId formatting
    const allSubmittedDishIds: unknown[] = votes.flatMap((v) => v?.dishes ?? []);

    const hasInvalidFormat = allSubmittedDishIds.some(
      (id) => typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)
    );

    if (hasInvalidFormat) {
      return res.status(400).json({ message: 'One or more dish IDs are invalid' });
    }

    // 3. Extract unique IDs and verify they exist in this hostel, are ACTIVE, and are ROTATING
    const uniqueSubmittedIds = Array.from(new Set(allSubmittedDishIds.map((id) => String(id).toLowerCase())));

    const validDishesCount = await Dish.countDocuments({
      _id: { $in: uniqueSubmittedIds },
      hostelId,
      status: 'ACTIVE',
      itemClass: 'ROTATING'
    });

    if (validDishesCount !== uniqueSubmittedIds.length) {
      return res.status(400).json({
        message: 'One or more selected dishes are invalid (must be active rotating dishes belonging to your hostel)'
      });
    }

    // 4. Save/Update student preferences. A dish counts once per student, so
    // repeats are dropped, whether in one category or across several.
    const remaining = new Set(uniqueSubmittedIds);
    const uniqueVotes = votes.map((v) => ({
      mealName: v?.mealName,
      categoryName: v?.categoryName,
      dishes: [v?.dishes ?? []].flat().map((id) => String(id).toLowerCase()).filter((id) => remaining.delete(id)),
    }));

    const updatedVotes = await StudentVote.findOneAndUpdate(
      { userId, hostelId },
      {
        votes: uniqueVotes,
        ...(wantsNewMenu !== undefined && { wantsNewMenu })
      },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    // 5. Build and publish a new menu in the background if enough students asked for one.
    // Not awaited: the student shouldn't wait for the solver.
    void maybeAutoGenerateMenu(hostelId.toString());

    return res.status(200).json({
      message: 'Preferences saved successfully',
      votes: updatedVotes
    });
};