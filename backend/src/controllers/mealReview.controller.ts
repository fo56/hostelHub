import { Request, Response } from 'express';
import { MealReview } from '../models/MealReview';
import { Dish } from '../models/Dish';
import mongoose from 'mongoose';
import { hostelToday } from '../utils/hostelTime';

const VALID_MEALS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];

export const submitMealReview = async (req: Request, res: Response) => {
    const {
      dishId,
      mealType,
      rating,
      comment,
      servedOn
    } = req.body;

    const { _id: studentId, hostelId } = req.user!;

    // Required fields
    if (!dishId || !mealType || !rating || !servedOn) {
      return res.status(400).json({
        message: 'dishId, mealType, rating, servedOn are required'
      });
    }

    //  Validate ObjectId
    if (!mongoose.Types.ObjectId.isValid(dishId)) {
      return res.status(400).json({
        message: 'Invalid dishId'
      });
    }

    // Validate meal type
    if (!VALID_MEALS.includes(mealType)) {
      return res.status(400).json({
        message: 'Invalid meal type'
      });
    }

    // Validate rating
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({
        message: 'Rating must be a whole number between 1 and 5'
      });
    }

    // Validate servedOn date
    const parsed = new Date(servedOn);
    if (isNaN(parsed.getTime())) {
      return res.status(400).json({
        message: 'Invalid servedOn date'
      });
    }

    // Store the meal's calendar day only (midnight UTC of the hostel's date).
    // Keeping the exact time let a student review the same dish again and
    // again by sending a different time of day.
    const servedDay = typeof servedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(servedOn)
      ? servedOn
      : hostelToday(parsed).date;
    const servedDate = new Date(`${servedDay}T00:00:00.000Z`);

    // Compare calendar days in the hostel's time zone: between midnight and
    // 5:30 AM in India, the hostel's today is already tomorrow in UTC.
    if (servedDay > hostelToday().date) {
      return res.status(400).json({
        message: 'Cannot review a future meal'
      });
    }

    // Validate dish
    const dish = await Dish.findOne({
      _id: dishId,
      hostelId,
      status: 'ACTIVE'
    });

    if (!dish) {
      return res.status(404).json({
        message: 'Dish not found or inactive'
      });
    }

    //  Ensure mealType matches dish
    if (dish.mealType !== mealType) {
      return res.status(400).json({
        message: 'Meal type does not match dish'
      });
    }

    // Prevent duplicate reviews
    const existingReview = await MealReview.findOne({
      hostelId,
      studentId,
      dishId,
      servedOn: servedDate
    });

    if (existingReview) {
      return res.status(409).json({
        message: 'You have already reviewed this meal'
      });
    }

    // Create review
    let review;
    try {
      review = await MealReview.create({
        hostelId,
        studentId,
        dishId,
        mealType,
        servedOn: servedDate,
        rating,
        comment
      });
    } catch (err: any) {
      // Two identical submissions at once: the unique index stops the second.
      if (err?.code === 11000) {
        return res.status(409).json({ message: 'You have already reviewed this meal' });
      }
      throw err;
    }

    return res.status(201).json({
      message: 'Review submitted successfully',
      reviewId: review._id
    });

};

// Students see each other's ratings and comments, but not who wrote them.
export const getDishReviews = async (req: Request, res: Response) => {
    const { dishId } = req.params;
    if (!mongoose.isValidObjectId(dishId)) {
      return res.status(400).json({ message: 'Invalid dishId' });
    }

    const reviews = await MealReview.find({ hostelId: req.user!.hostelId, dishId })
      .select('rating comment servedOn')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({ reviews });
};
