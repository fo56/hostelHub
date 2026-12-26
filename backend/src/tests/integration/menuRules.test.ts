import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Dish } from '../../models/Dish';
import { Hostel } from '../../models/Hostel';
import { buildMessMenu } from '../../services/menuBuilder.service';
import { computeMenuRecommendations } from '../../services/menuComputation.service';
import { startDatabase, stopDatabase, clearDatabase, seedHostel, SeededHostel } from './harness';

let a: SeededHostel;

beforeAll(startDatabase, 120_000);
afterAll(stopDatabase);
beforeEach(async () => {
  await clearDatabase();
  a = await seedHostel('A');
});

const always = { '==': [1, 1] };
const never = { '==': [1, 2] };
const onDay = (day: number) => ({ '==': [{ var: 'day' }, day] });

const addDish = (name: string, fields: Record<string, unknown> = {}) =>
  Dish.create({ hostelId: a.id, name, mealType: 'Lunch', category: 'Main Course', status: 'ACTIVE', priceScore: 3, healthScore: 3, ...fields });

/** Builds a menu under the given rules. `served` lists the dish names by meal, day and category. */
const build = async (rules: Record<string, unknown>[]) => {
  await Hostel.updateOne({ _id: a.id }, { menuConstraints: rules });
  await computeMenuRecommendations(a.id);
  const menu = await buildMessMenu(a.id);
  const names = new Map((await Dish.find({ hostelId: a.id }).lean()).map((d) => [String(d._id), d.name]));
  const served = menu.meals.flatMap((m) =>
    m.slots.flatMap((s, day) =>
      s.rotatingItems.map((ri) => ({ meal: m.mealName, day, category: ri.category!, name: names.get(String(ri.item))! }))
    )
  );
  return { served, warnings: menu.solverFailures };
};

describe('menu rules', () => {
  beforeEach(async () => {
    // Paneer is the best dish, so only a rule can hold it back.
    await addDish('Paneer', { healthScore: 5, priceScore: 1 });
    for (const name of ['Rajma', 'Chole', 'Kadhi']) await addDish(name);
  });

  it('a limit with a condition only counts the days the condition covers', async () => {
    const { served, warnings } = await build([
      { action: 'LIMIT', appliesTo: { tag: 'Paneer' }, condition: { '==': [{ var: 'isWeekend' }, true] }, max: 0, sourcePhrase: 'no paneer at weekends' },
    ]);
    const days = served.filter((s) => s.name === 'Paneer').map((s) => s.day);
    expect(days.length).toBeGreaterThan(0);
    expect(days.every((d) => d < 5)).toBe(true);
    expect(warnings).toEqual([]);
  });

  it('when rules clash, only the clashing one is left out, and it is named', async () => {
    const { served, warnings } = await build([
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Rajma' }, condition: onDay(0), sourcePhrase: 'rajma on Monday' },
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Chole' }, condition: onDay(0), sourcePhrase: 'chole on Monday' },
      { action: 'LIMIT', appliesTo: { tag: 'Paneer' }, condition: always, max: 1, sourcePhrase: 'paneer once a week' },
    ]);
    expect(served).toHaveLength(7);
    expect(served.find((s) => s.day === 0)!.name).toBe('Rajma');
    expect(served.filter((s) => s.name === 'Paneer')).toHaveLength(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('chole on Monday');
  });

  it('a required dish that another rule bans that day is reported, not ignored', async () => {
    const { served, warnings } = await build([
      { action: 'ALLOW_IF', appliesTo: { tag: 'Rajma' }, condition: never, sourcePhrase: 'never rajma' },
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Rajma' }, condition: onDay(2), sourcePhrase: 'rajma on Wednesday' },
    ]);
    expect(served.some((s) => s.name === 'Rajma')).toBe(false);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('rajma on Wednesday');
  });

  it('a kind of dish required every day wins over the variety cap', async () => {
    const { served, warnings } = await build([
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Rajma' }, condition: always, sourcePhrase: 'rajma daily' },
    ]);
    expect(served.filter((s) => s.name === 'Rajma')).toHaveLength(7);
    expect(warnings).toEqual([]);
  });

  it('rules that ban every dish leave the category empty instead of being ignored', async () => {
    const { served } = await build([
      { action: 'ALLOW_IF', appliesTo: { categoryName: 'Main Course' }, condition: never, sourcePhrase: 'no main course' },
    ]);
    expect(served).toEqual([]);
  });

  it('switched-off categories are not filled', async () => {
    await addDish('Gulab Jamun', { category: 'Dessert' });
    await Hostel.updateOne({ _id: a.id }, {
      mealPlan: [{ mealName: 'Lunch', offDays: [], categories: [{ categoryName: 'Main Course' }, { categoryName: 'Dessert', isActive: false }] }],
    });
    const { served } = await build([]);
    expect(served).toHaveLength(7);
    expect(new Set(served.map((s) => s.category))).toEqual(new Set(['Main Course']));
  });
});
