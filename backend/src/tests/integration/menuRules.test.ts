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

  it('a word in a rule matches whole words of a dish name, and a condition can narrow it to a category', async () => {
    await Hostel.updateOne({ _id: a.id }, { $push: { 'mealPlan.$[m].categories': { categoryName: 'Dessert' } } }, { arrayFilters: [{ 'm.mealName': 'Lunch' }] });
    await Dish.deleteMany({ hostelId: a.id, name: 'Dal A' });
    await addDish('Meethi Dalia', { healthScore: 5, priceScore: 1 });
    await addDish('Moong Dal Halwa', { category: 'Dessert' });
    await addDish('Toor Dal', { healthScore: 1, priceScore: 5 });
    const mondayDal = { action: 'REQUIRE_IF', appliesTo: { tag: 'Dal' }, sourcePhrase: 'dal on Monday' };
    const { served, warnings } = await build([
      { ...mondayDal, condition: { and: [onDay(0), { '!=': [{ var: 'category' }, 'Dessert'] }] } },
    ]);
    expect(served.find((s) => s.day === 0 && s.category === 'Main Course')!.name).toBe('Toor Dal');
    expect(warnings).toEqual([]);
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
    const { served, warnings } = await build([
      { action: 'ALLOW_IF', appliesTo: { categoryName: 'Main Course' }, condition: never, sourcePhrase: 'no main course' },
    ]);
    expect(served).toEqual([]);
    expect(warnings).toEqual(['Lunch, Main Course: 7 days left empty, because the rules allow no dish.']);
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

describe('rules across the whole week', () => {
  const twoMeals = [
    { mealName: 'Lunch', offDays: [], categories: [{ categoryName: 'Main Course' }, { categoryName: 'Side' }] },
    { mealName: 'Dinner', offDays: [], categories: [{ categoryName: 'Main Course' }] },
  ];
  const paneerRule = (fields: Record<string, unknown> = {}) => ({
    action: 'LIMIT', appliesTo: { tag: 'Paneer' }, condition: always, max: 2, windowSize: 7, sourcePhrase: 'paneer twice a week', ...fields,
  });
  const paneerIn = (served: Awaited<ReturnType<typeof build>>['served']) => served.filter((s) => s.name.includes('Paneer'));

  beforeEach(async () => {
    await Hostel.updateOne({ _id: a.id }, { mealPlan: twoMeals });
    for (const [mealType, category] of [['Lunch', 'Main Course'], ['Lunch', 'Side'], ['Dinner', 'Main Course']]) {
      const place = `${mealType} ${category}`;
      await addDish(`Paneer ${place}`, { mealType, category, healthScore: 5, priceScore: 1 });
      for (const n of [1, 2, 3]) await addDish(`Veg ${n} ${place}`, { mealType, category });
    }
  });

  it('one limit covers every meal and category', async () => {
    const { served, warnings } = await build([paneerRule()]);
    expect(served).toHaveLength(21);
    expect(paneerIn(served)).toHaveLength(2);
    expect(warnings).toEqual([]);
  });

  it('a limit on one meal leaves the other meals alone', async () => {
    const { served } = await build([paneerRule({ appliesTo: { tag: 'Paneer', mealType: 'Lunch' }, max: 1 })]);
    expect(paneerIn(served).filter((s) => s.meal === 'Lunch')).toHaveLength(1);
    expect(paneerIn(served).filter((s) => s.meal === 'Dinner').length).toBeGreaterThan(1);
  });

  it('a limit on one category covers that category in every meal, and no other', async () => {
    const { served } = await build([paneerRule({ appliesTo: { tag: 'Paneer', categoryName: 'Main Course' }, max: 1 })]);
    expect(paneerIn(served).filter((s) => s.category === 'Main Course')).toHaveLength(1);
    expect(paneerIn(served).filter((s) => s.category === 'Side').length).toBeGreaterThan(1);
  });

  it('a limit over a few days covers every meal in those days', async () => {
    const { served } = await build([paneerRule({ max: 1, windowSize: 3 })]);
    const days = paneerIn(served).map((s) => s.day).sort();
    expect(days.length).toBeGreaterThan(1);
    days.slice(1).forEach((day, i) => expect(day - days[i]).toBeGreaterThanOrEqual(3));
  });

  it('a required dish is served at least once that day, so it fits under a weekly limit', async () => {
    const { served, warnings } = await build([
      paneerRule({ max: 1 }),
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Paneer' }, condition: onDay(4), sourcePhrase: 'paneer on Friday' },
    ]);
    expect(paneerIn(served).map((s) => s.day)).toEqual([4]);
    expect(warnings).toEqual([]);
  });

  it('clashing rules are named once, not once per meal', async () => {
    const { served, warnings } = await build([
      paneerRule({ max: 1 }),
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Paneer' }, condition: always, sourcePhrase: 'paneer daily' },
    ]);
    expect(paneerIn(served)).toHaveLength(1);
    expect(served).toHaveLength(21);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('paneer daily');
  });

  it('the variety cap never makes two rules clash', async () => {
    const { served, warnings } = await build([
      { action: 'LIMIT', appliesTo: { tag: 'Veg 1 Lunch Side' }, condition: always, max: 1, sourcePhrase: 'veg 1 once' },
      { action: 'ALLOW_IF', appliesTo: { tag: 'Veg 3 Lunch Side' }, condition: never, sourcePhrase: 'no veg 3' },
      { action: 'REQUIRE_IF', appliesTo: { tag: 'Veg', mealType: 'Lunch', categoryName: 'Side' }, condition: always, sourcePhrase: 'veg side daily' },
    ]);
    expect(warnings).toEqual([]);
    expect(served.filter((s) => s.name === 'Veg 2 Lunch Side')).toHaveLength(6);
  });
});
