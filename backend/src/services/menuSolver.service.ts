/**
 * Plans a week of rotating dishes under the hostel's menu rules, with an
 * integer-programming solver. Reads no data itself: menuBuilder.service.ts
 * collects the slots, rules and serving history.
 */
import type { Types } from 'mongoose';
import solver from 'javascript-lp-solver';
import jsonLogic from 'json-logic-js';
import { escapeRegex } from '../utils/text';

export interface Rule {
  action: 'ALLOW_IF' | 'REQUIRE_IF' | 'LIMIT';
  appliesTo: { mealType?: string; categoryName?: string; dishId?: string | Types.ObjectId; tag?: string };
  condition: object;
  max?: number;
  windowSize?: number;
  sourcePhrase: string;
}

interface RuleContext {
  day: number;
  mealType: string;
  dishId: string;
  dishTags: string[];
  dishName: string;
  /** The dish's category, such as "Dessert". */
  category?: string;
  daysSinceLastServed: number | null;
  isWeekend: boolean;
}

/** Whether a dish name has these words in it, also as a plural. "Dal" is in "Moong Dal" but not in "Dalia". */
const nameHas = (name: string, words: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(words.trim())}(?:e?s)?(?![\\p{L}\\p{N}])`, 'iu').test(name);

function ruleApplies(rule: Rule, ctx: RuleContext): boolean {
  if (rule.appliesTo.mealType && rule.appliesTo.mealType !== ctx.mealType) return false;
  // Rules loaded from the database hold an ObjectId here, not a string.
  if (rule.appliesTo.dishId && String(rule.appliesTo.dishId) !== ctx.dishId) return false;
  if (rule.appliesTo.tag) {
     const hasTag = ctx.dishTags.some(t => t.toLowerCase() === rule.appliesTo.tag!.toLowerCase());
     const hasName = nameHas(ctx.dishName, rule.appliesTo.tag);
     if (!hasTag && !hasName) return false;
  }
  if ((rule.appliesTo as any).dishNameMatch && !ctx.dishName.toLowerCase().includes((rule.appliesTo as any).dishNameMatch.toLowerCase())) return false;
  return true;
}

/** Whether a rule's condition holds. `onError` is the answer for a condition that can't be read. */
function conditionHolds(rule: Rule, ctx: RuleContext, onError: boolean): boolean {
  try {
    return Boolean(jsonLogic.apply(rule.condition as any, ctx));
  } catch (e) {
    return onError;
  }
}

function passesAllowIf(ctx: RuleContext, rules: Rule[]): boolean {
  return rules.every((r) => r.action !== 'ALLOW_IF' || !ruleApplies(r, ctx) || conditionHolds(r, ctx, false));
}

const isRequiredBy = (rule: Rule, ctx: RuleContext) =>
  rule.action === 'REQUIRE_IF' && ruleApplies(rule, ctx) && conditionHolds(rule, ctx, false);

// A limit without a condition always counts.
const isLimitedBy = (rule: Rule, ctx: RuleContext) =>
  rule.action === 'LIMIT' && ruleApplies(rule, ctx) && (rule.condition === undefined || conditionHolds(rule, ctx, true));

export interface Candidate {
  dishId: string;
  finalScore: number;
  tags: string[];
  name: string;
}

/** One meal and category, with the days it needs a dish on. */
export interface PlanSlot {
  mealType: string;
  categoryName?: string;
  openDays: number[];
  candidates: Candidate[];
}

/** For each slot, in order: day index -> chosen dishId. */
type WeekPlan = Map<number, string>[];

// Far above any dish's score (0-200), so neither happens unless nothing else is possible.
const EMPTY_DAY_COST = 100_000;
const OVER_CAP_COST = 10_000;
// Below the cap's cost, so a dish still comes back on another day before it goes over its cap.
const DAY_AFTER_COST = 1_000;

const inScope = (rule: Rule, slot: PlanSlot) =>
  !rule.appliesTo?.categoryName || slot.categoryName === undefined || rule.appliesTo.categoryName === slot.categoryName;

function contextFor(slot: PlanSlot, dish: Candidate, day: number, historyMap: Map<string, number | null>): RuleContext {
  return {
    day,
    mealType: slot.mealType,
    dishId: dish.dishId,
    dishTags: dish.tags,
    dishName: dish.name,
    category: slot.categoryName,
    daysSinceLastServed: historyMap.get(dish.dishId) ?? null,
    isWeekend: day >= 5,
  };
}

/** The limits this serving counts towards: one per rule, or one per window of days. */
function limitKeys(rule: Rule, ruleId: number, day: number): string[] {
  if (!rule.windowSize || rule.windowSize <= 1) return [`limit_${ruleId}`];
  const keys: string[] = [];
  for (let start = Math.max(0, day - rule.windowSize + 1); start <= day; start++) keys.push(`limit_${ruleId}_from_${start}`);
  return keys;
}

/**
 * Picks a dish for every open day of the given slots, all at once, so that one
 * rule can count servings across several meals and categories.
 *
 * Uses a Mixed-Integer Linear Programming (MILP) model. Each variable is one dish
 * in one slot on one day. Every slot gets exactly one dish a day, unless the rules
 * ban them all, and the total score is as high as the rules allow.
 *
 * - ALLOW_IF removes dishes from days.
 * - LIMIT caps the servings of all matching dishes in all the slots together.
 * - REQUIRE_IF asks for at least one matching dish that day, in any of the slots.
 *
 * @returns The plan, or null if the rules can't all be met. A day on which the
 *   rules allow no dish is missing from the plan.
 */
export function solveWeek(
  slots: PlanSlot[],
  rules: Rule[],
  historyMap: Map<string, number | null>,
  variantLabel: string
): WeekPlan | null {
  const model: any = { optimize: 'score', opType: 'max', constraints: {}, variables: {}, ints: {} };
  const servings = new Map<string, { slotId: number; dishId: string; day: number }>();

  slots.forEach((slot, slotId) => {
    const { openDays, candidates } = slot;
    // Variety: no dish comes back until there are too few dishes to fill the week.
    const cap = Math.ceil(openDays.length / (candidates.length || 1));

    for (const day of openDays) {
      model.constraints[`slot_${slotId}_${day}`] = { equal: 1 };
      const emptyKey = `empty_${slotId}_${day}`;
      model.variables[emptyKey] = { score: -EMPTY_DAY_COST, [`slot_${slotId}_${day}`]: 1 };
      model.ints[emptyKey] = 1;
    }

    const options = candidates.map((dish) => {
      const days = openDays.map((day) => {
        const ctx = contextFor(slot, dish, day, historyMap);
        const keys: string[] = [];
        rules.forEach((rule, ruleId) => {
          if (!inScope(rule, slot)) return;
          if (isRequiredBy(rule, ctx)) {
            // Registered even if another rule bans the dish. If every match is
            // banned, the model has no solution, so the clash is noticed.
            const key = `require_${ruleId}_${day}`;
            model.constraints[key] = { min: 1 };
            keys.push(key);
          }
          if (isLimitedBy(rule, ctx)) {
            for (const key of limitKeys(rule, ruleId, day)) {
              model.constraints[key] = { max: rule.max ?? 1 };
              keys.push(key);
            }
          }
        });
        return { day, keys, allowed: passesAllowIf(ctx, rules.filter((r) => inScope(r, slot))) };
      }).filter((d) => d.allowed);

      // Cross-week penalty if served recently, tripled for the variant that avoids repeats.
      const daysSince = historyMap.get(dish.dishId) ?? null;
      const historyPenalty = daysSince === null ? 0 : (50 / (daysSince + 1)) * (variantLabel === 'Low Repetition' ? 3 : 1);
      // Scale finalScore (0-1) up to heavily prioritize student votes (0-200)
      return { dish, days, score: dish.finalScore * 200 - historyPenalty };
    });

    // Dishes that every rule treats the same differ only in score, so the best few of
    // them are enough to fill the week. This keeps large dish lists fast to solve.
    const enough = Math.ceil(openDays.length / cap);
    const taken = new Map<string, number>();
    for (const { dish, days, score } of [...options].sort((x, y) => y.score - x.score)) {
      const kind = JSON.stringify(days);
      const rank = taken.get(kind) ?? 0;
      if (days.length === 0 || rank >= enough) continue;
      taken.set(kind, rank + 1);

      const capKey = `cap_${slotId}_${dish.dishId}`;
      model.constraints[capKey] = { max: cap };
      model.variables[`over_${slotId}_${dish.dishId}`] = { score: -OVER_CAP_COST, [capKey]: -1 };

      for (const { day, keys } of days) {
        const varKey = `dish_${slotId}_${dish.dishId}_${day}`;
        servings.set(varKey, { slotId, dishId: dish.dishId, day });
        model.variables[varKey] = { score, [`slot_${slotId}_${day}`]: 1, [capKey]: 1 };
        for (const key of keys) model.variables[varKey][key] = 1;
        // Dishes repeat when there are too few, or when rules hold the others back,
        // but not two days running if it can be helped.
        for (const start of [day - 1, day]) {
          const pairKey = `pair_${slotId}_${dish.dishId}_${start}`;
          model.constraints[pairKey] = { max: 1 };
          model.variables[varKey][pairKey] = 1;
          model.variables[`again_${slotId}_${dish.dishId}_${start}`] = { score: -DAY_AFTER_COST, [pairKey]: -1 };
        }
        model.ints[varKey] = 1;
      }
    }
  });

  const result = solver.Solve(model) as any;
  if (!result.feasible) return null;

  const plan: WeekPlan = slots.map(() => new Map<number, string>());
  for (const [varKey, { slotId, dishId, day }] of servings) {
    if (result[varKey] > 0.5) plan[slotId].set(day, dishId);
  }
  return plan;
}

/** Solves one meal category on its own. See `solveWeek`. */
export function solveMealAssignment(
  candidates: Candidate[],
  openDays: number[],
  mealType: string,
  rules: Rule[],
  historyMap: Map<string, number | null>,
  variantLabel: string
): Map<number, string> | null {
  return solveWeek([{ mealType, openDays, candidates }], rules, historyMap, variantLabel)?.[0] ?? null;
}

/**
 * Groups slots that have to be planned together because a limit or a requirement
 * covers dishes in more than one of them. Smaller groups are much faster to solve.
 */
function groupSlots(slots: PlanSlot[], rules: Rule[], historyMap: Map<string, number | null>): number[][] {
  let groups = slots.map((_, id) => [id]);
  for (const rule of rules) {
    const covers = (slot: PlanSlot) => inScope(rule, slot) && slot.candidates.some((dish) =>
      slot.openDays.some((day) => {
        const ctx = contextFor(slot, dish, day, historyMap);
        return isLimitedBy(rule, ctx) || isRequiredBy(rule, ctx);
      }));
    const covered = new Set(slots.flatMap((slot, id) => (covers(slot) ? [id] : [])));
    const joined = groups.filter((group) => group.some((id) => covered.has(id)));
    if (joined.length > 1) groups = [...groups.filter((group) => !joined.includes(group)), joined.flat().sort((x, y) => x - y)];
  }
  return groups;
}

/**
 * Plans the whole week, leaving out only the rules that can't be met.
 *
 * If all the rules can't hold together, they are added one at a time in the
 * order the admin wrote them, and each one that leaves no solution is dropped.
 * So when two rules clash, the earlier one wins.
 */
export function planWeek(
  slots: PlanSlot[],
  rules: Rule[],
  historyMap: Map<string, number | null>,
  variantLabel: string
): { plan: WeekPlan; droppedRules: Rule[] } {
  const plan: WeekPlan = slots.map(() => new Map<number, string>());
  const dropped = new Set<Rule>();

  for (const group of groupSlots(slots, rules, historyMap)) {
    const solve = (subset: Rule[]) => solveWeek(group.map((id) => slots[id]), subset, historyMap, variantLabel);

    let best = solve(rules);
    if (!best) {
      best = solve([]);
      const kept: Rule[] = [];
      for (const rule of rules) {
        const next = solve([...kept, rule]);
        if (next) {
          best = next;
          kept.push(rule);
        } else {
          dropped.add(rule);
        }
      }
    }
    group.forEach((id, i) => { plan[id] = best?.[i] ?? plan[id]; });
  }
  return { plan, droppedRules: rules.filter((rule) => dropped.has(rule)) };
}
