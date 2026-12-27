import jsonLogic from 'json-logic-js';

const ACTIONS = ['ALLOW_IF', 'REQUIRE_IF', 'LIMIT'];
const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];

const isObject = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWholeNumber = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;

/**
 * Keeps only the fields a rule can have, and drops blank ones: a blank dishId
 * or mealType means "not set". Anything that isn't an object is returned as it
 * is, for validateConstraints to report.
 */
export function cleanConstraints(rules: unknown[]): unknown[] {
  return rules.map((r) => {
    if (!isObject(r) || !isObject(r.appliesTo)) return r;
    const { mealType, categoryName, dishId, tag } = r.appliesTo;
    const appliesTo = Object.fromEntries(
      Object.entries({ mealType, categoryName, dishId, tag }).filter(([, v]) => v !== undefined && v !== null && v !== '')
    );
    const { action, condition, max, windowSize, sourcePhrase } = r;
    return { action, appliesTo, condition, max: max ?? undefined, windowSize: windowSize ?? undefined, sourcePhrase };
  });
}

/** Checks rules before they are previewed or saved. */
export function validateConstraints(
  rules: unknown[],
  validDishIds: Set<string>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  const syntheticContexts = [
    { day: 0, mealType: 'Lunch', dishTags: ['paneer', 'spicy'], daysSinceLastServed: null, isWeekend: false },
    { day: 3, mealType: 'Dinner', dishTags: [], daysSinceLastServed: 2, isWeekend: false },
    { day: 6, mealType: 'Breakfast', dishTags: ['sweet'], daysSinceLastServed: 5, isWeekend: true },
  ];

  rules.forEach((r, i) => {
    if (!isObject(r)) {
      errors.push(`Rule ${i + 1} is not a rule.`);
      return;
    }
    const named = typeof r.sourcePhrase === 'string' && r.sourcePhrase.trim() !== '';
    const label = named ? `Rule "${r.sourcePhrase}"` : `Rule ${i + 1}`;
    if (!named) errors.push(`${label} has no description.`);

    if (!ACTIONS.includes(r.action)) errors.push(`${label} has an unknown action.`);

    if (!isObject(r.appliesTo)) {
      errors.push(`${label} doesn't say what it applies to.`);
    } else {
      const { mealType, categoryName, dishId, tag } = r.appliesTo;
      if (mealType && !MEAL_TYPES.includes(mealType)) errors.push(`${label} names a meal that doesn't exist.`);
      if ([categoryName, tag].some((v) => v && typeof v !== 'string')) errors.push(`${label} has a category or tag that isn't text.`);
      if (dishId && !validDishIds.has(dishId)) {
        errors.push(`${label} references a dish that doesn't exist in the catalog.`);
      }
    }

    if (r.action === 'LIMIT') {
      if (!isWholeNumber(r.max)) errors.push(`${label} is a LIMIT rule but has an invalid or missing 'max' value.`);
      if (r.windowSize !== undefined && !isWholeNumber(r.windowSize)) {
        errors.push(`${label} has an invalid number of days in 'windowSize'.`);
      }
    }

    if (r.condition !== true && (!isObject(r.condition) || Object.keys(r.condition).length === 0)) {
      errors.push(`${label} could not be read by the AI. Preview the rules again.`);
      return;
    }

    // The solver places a whole week at once, so there is no "count so far
    // this week" to give a rule. Use a LIMIT rule to cap counts instead.
    if (JSON.stringify(r.condition).includes('weekCount')) {
      errors.push(`${label} uses weekCount, which is not supported. Use a LIMIT rule to cap how often a dish appears.`);
    }

    // Dry run the jsonLogic
    if (r.condition !== true) {
      for (const ctx of syntheticContexts) {
        try {
          const result = jsonLogic.apply(r.condition as any, ctx);
          if (result === undefined) {
             errors.push(`${label} evaluated to undefined. Logic tree might be malformed.`);
             break;
          }
        } catch (err: any) {
          errors.push(`${label} contains an invalid logic condition: ${err.message}`);
          break;
        }
      }
    }
  });

  return { valid: errors.length === 0, errors };
}
