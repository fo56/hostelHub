import { Request, Response } from 'express';
import type { Types } from 'mongoose';
import { Dish } from '../models/Dish';
import { ActivityLog } from '../models/ActivityLog';
import { escapeRegex } from '../utils/text';

/** Finds a dish with the same name in this meal of the hostel, ignoring capitals and outer spaces. */
export const findByName = (hostelId: string | Types.ObjectId, mealType: string, name: string) =>
  Dish.findOne({ hostelId, mealType: String(mealType), name: { $regex: `^${escapeRegex(name.trim())}$`, $options: 'i' } });

// Admin can suggest/add a dish directly
export const createAdminDish = async (req: Request, res: Response) => {
    const { name, mealType, category, tags, priceScore, healthScore, itemClass } = req.body;
    const adminId = req.user?._id;
    const hostelId = req.user?.hostelId;

    if (!adminId || !hostelId) {
      return res.status(400).json({ message: 'User context missing' });
    }

    if (!name || !mealType || !category) {
      return res.status(400).json({ message: 'Name, mealType, and category are required' });
    }
    if (typeof name !== 'string') return res.status(400).json({ message: 'Name must be text' });

    const existingDish = await findByName(hostelId, mealType, name);

    if (existingDish) {
      return res.status(409).json({ message: `This dish already exists for ${mealType}` });
    }

    const validPriceScore = typeof priceScore === 'number' && priceScore >= 1 && priceScore <= 5 ? priceScore : 3;
    const validHealthScore = typeof healthScore === 'number' && healthScore >= 1 && healthScore <= 5 ? healthScore : 3;

    const dish = await Dish.create({
      hostelId,
      name,
      mealType,
      category,
      tags: tags || [],
      status: 'ACTIVE', 
      itemClass: itemClass || 'ROTATING',
      priceScore: validPriceScore,
      healthScore: validHealthScore,
      suggestedBy: adminId,
      approvedBy: adminId
    });

    await ActivityLog.create({
      hostelId,
      userId: adminId,
      action: `ADMIN_CREATED_DISH:${dish.name}`,});

    return res.status(201).json({ message: 'Dish created and activated successfully', dish });
};

// Student suggests a new dish. There is no limit on how many yet.
export const suggestDish = async (req: Request, res: Response) => {
    const { name, mealType, category, tags } = req.body;
    const { _id: userId, hostelId } = req.user!;

    if (!name || !mealType || !category) {
      return res.status(400).json({ message: 'name, mealType, category are required' });
    }
    if (typeof name !== 'string') return res.status(400).json({ message: 'Name must be text' });

    const existingDish = await findByName(hostelId, mealType, name);

    if (existingDish) {
      return res.status(409).json({ message: `This dish already exists for ${mealType}` });
    }

    const dish = await Dish.create({
      hostelId,
      name,
      mealType,
      category,
      tags: tags || [],
      status: 'UNDER_REVIEW',
      suggestedBy: userId
    });

    await ActivityLog.create({
      hostelId,
      userId,
      action: 'SUGGEST_DISH',});

    return res.status(201).json({ message: 'Dish suggestion submitted for review', dishId: dish._id });
};