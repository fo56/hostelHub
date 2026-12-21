import { describe, it, expect } from 'vitest';
import { validateConstraints } from '../services/menuConstraintValidator.service';

describe('validateConstraints', () => {
  it('rejects rules that use weekCount, which the solver never fills', () => {
    const result = validateConstraints(
      [{ action: 'ALLOW_IF', appliesTo: { tag: 'paneer' }, condition: { '<': [{ var: 'weekCount.paneer' }, 2] }, sourcePhrase: 'paneer at most twice' }],
      new Set()
    );
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/weekCount/);
  });

  it('accepts a rule on the supported variables', () => {
    const result = validateConstraints(
      [{ action: 'ALLOW_IF', appliesTo: { tag: 'paneer' }, condition: { '==': [{ var: 'isWeekend' }, true] }, sourcePhrase: 'paneer on weekends' }],
      new Set()
    );
    expect(result).toEqual({ valid: true, errors: [] });
  });
});
