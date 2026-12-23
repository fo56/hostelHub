import { MessMenu } from '../models/MessMenu'
import { formatMeal } from '../utils/formatMeal';
import { hostelToday } from '../utils/hostelTime';

// CURRENT PUBLISHED MENU
export async function getCurrentMenu(hostelId: string) {
  const menu = await MessMenu.findOne({
    hostelId,
    status: 'PUBLISHED'
  })
    .sort({ publishedAt: -1 })
    .populate('meals.slots.fixedItems', 'name mealType priceScore healthScore category')
    .populate('meals.slots.rotatingItems.item', 'name mealType priceScore healthScore category');

  return menu
}

// TODAY’S SERVED DISHES
export async function getTodayMenu(hostelId: string) {
  const menu = await getCurrentMenu(hostelId)
  if (!menu) return null

  const { date, dayIndex } = hostelToday()

  const todayMeals = menu.meals.map(meal => ({
    mealName: meal.mealName,
    slot: meal.slots?.[dayIndex] || null
  }));

  const todayMenu = {
    date,
    dayIndex,
    meals: todayMeals
  }

  return todayMenu
}