import { MessMenu } from '../models/MessMenu'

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
