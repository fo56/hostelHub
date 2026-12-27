/**
 * Handles the construction of the final weekly Mess Menu for a hostel using MILP solver.
 */
import { MenuRecommendation } from '../models/MenuRecommendation';
import { MessMenu } from '../models/MessMenu';
import { Dish } from '../models/Dish';
import { Hostel } from '../models/Hostel';
import { planWeek, type Candidate, type PlanSlot, type Rule } from './menuSolver.service';
import { logger } from '../utils/logger';

/**
 * Master orchestrator function to generate a full week's mess menu.
 * 
 * Workflow:
 * 1. Fetches hostel configurations and active menu rules.
 * 2. Compiles historical dish served dates to penalize repetition across consecutive weeks.
 * 3. Retrieves computed dish recommendations/scores from `MenuRecommendation`.
 * 4. Collects every active meal and category of the hostel's meal plan (e.g., Breakfast -> Main Course).
 * 5. Plans all of them together using MILP, so a rule counts across the whole week.
 * 6. Constructs and returns (or persists) the final Menu document.
 *
 * @param hostelId - Target hostel for menu generation.
 * @param variantLabel - Toggles specific algorithmic tweaks (default: 'Standard').
 * @param publishMethod - Sets the menu state upon creation (default: 'MANUAL').
 * @returns The newly constructed and saved MessMenu document.
 */
export const buildMessMenu = async (hostelId: string, variantLabel: string = 'Standard', publishMethod: 'MANUAL' | 'AUTO' = 'MANUAL') => {
  const now = new Date();

  const hostel = await Hostel.findById(hostelId);
  if (!hostel || !hostel.mealPlan) throw new Error('Hostel or meal plan not found');

  // Build History Map (walk by effectiveFrom descending to find recent service dates)
  // We'll limit to last 60 days of menus to keep it bounded.
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  // Any menu that was in service at some point in the last 60 days, including the live one.
  const pastMenus = await MessMenu.find({
      hostelId,
      effectiveFrom: { $ne: null },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: sixtyDaysAgo } }],
    })
      .populate({ path: 'meals.slots.rotatingItems.item', select: '_id name' })
      .sort({ effectiveFrom: -1 }).lean();
  
  const historyMap = new Map<string, number | null>();
  
  function getDaysAgoForDayIndex(dayIndex: number, from: Date, to: Date): number | null {
     let d = new Date(to);
     while (d >= from) {
         if ((d.getUTCDay() === 0 ? 6 : d.getUTCDay() - 1) === dayIndex) {
             return Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
         }
         d = new Date(d.getTime() - 24 * 60 * 60 * 1000);
     }
     return null;
  }

  for (let w = 0; w < pastMenus.length; w++) {
      const menu = pastMenus[w];
      const from = menu.effectiveFrom!;
      const to = menu.effectiveTo || now;
      
      const daysAgoMap: (number | null)[] = [];
      for (let d = 0; d < 7; d++) {
          daysAgoMap[d] = getDaysAgoForDayIndex(d, from, to);
      }

      for (const meal of menu.meals) {
          for (let d = 0; d < 7; d++) {
             const slot = meal.slots[d];
             if (slot && slot.status === 'SCHEDULED' && slot.rotatingItems) {
                const daysAgo = daysAgoMap[d];
                if (daysAgo !== null) {
                    for (const ri of slot.rotatingItems) {
                       // After populate, ri.item IS the Dish doc — read _id directly
                       const dishId = (ri.item as any)?._id?.toString();
                       if (dishId) {
                          const existing = historyMap.get(dishId);
                          if (existing === undefined || existing === null || daysAgo < existing) {
                              historyMap.set(dishId, daysAgo);
                          }
                       }
                    }
                }
             }
          }
      }
  }

  const rules: Rule[] = (hostel.menuConstraints as any) || [];
  const generatedMeals = [];
  const slots: (PlanSlot & { daySlots: any[] })[] = [];

  for (const mealPlanItem of hostel.mealPlan) {
    if (mealPlanItem.isActive === false) continue;
    const mealName = mealPlanItem.mealName;
    
    const fixedItems = await Dish.find({ hostelId, mealType: mealName, itemClass: 'FIXED', status: 'ACTIVE' });
    const fixedIds = fixedItems.map(s => s._id);

    const daySlots: any[] = Array.from({ length: 7 }, () => ({ 
      status: 'SCHEDULED', 
      fixedItems: fixedIds, 
      rotatingItems: [] 
    }));

    // Pass 1: Handle offDays
    const openDays: number[] = [];
    for (let i = 0; i < 7; i++) {
        const jsDayIndex = (i + 1) % 7; 
        const isOffDay = mealPlanItem.offDays?.includes(jsDayIndex);

        if (isOffDay) {
            daySlots[i].status = 'CLOSED';
        } else {
            openDays.push(i);
        }
    }

    // Collect each category; they are planned together below
    for (const category of mealPlanItem.categories) {
      if (category.isActive === false) continue;
      const catName = category.categoryName;
      const recommendations = await MenuRecommendation.find({
        hostelId, mealName, categoryName: catName
      }).populate({ path: 'dishId', select: 'tags name' });

      const candidates = recommendations
         .filter(r => r.dishId)
         .map((r: any) => ({
            dishId: r.dishId._id.toString(),
            name: r.dishId.name,
            tags: r.dishId.tags || [],
            finalScore: r.finalScore || 0
         }));

      if (candidates.length === 0) {
        continue;
      }
      slots.push({ mealType: mealName, categoryName: catName, openDays, candidates, daySlots });
    }

    generatedMeals.push({
      mealName,
      slots: daySlots
    });
  }

  const { plan, droppedRules } = planWeek(slots, rules, historyMap, variantLabel);
  slots.forEach(({ categoryName, daySlots }, slotId) => {
    for (const [day, dishId] of plan[slotId]) daySlots[day].rotatingItems.push({ category: categoryName, item: dishId });
  });

  // The menu page shows these to the admin.
  const solverFailures = droppedRules.map(
    (rule) => `The rule "${rule.sourcePhrase}" was left out because it can't be met together with the other rules.`
  );
  slots.forEach(({ mealType, categoryName, openDays }, slotId) => {
    const empty = openDays.length - plan[slotId].size;
    if (empty > 0) solverFailures.push(`${mealType}, ${categoryName}: ${empty} day${empty === 1 ? '' : 's'} left empty, because the rules allow no dish.`);
  });
  solverFailures.forEach((warning) => logger.warn('MENU', warning));

  return await MessMenu.create({
    hostelId,
    status: 'DRAFT',
    variantLabel,
    meals: generatedMeals,
    publishMethod,
    solverFailures,
    generatedAt: new Date()
  });
}