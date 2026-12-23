import { describe, expect, it } from 'vitest';
import { ALL_RULES, RULES } from '../../test/fixtures.ts';
import { toRuleSet } from './lender-rules.ts';

describe('rule set version', () => {
  it('is stable for equal rules and changes with any rule', () => {
    const { version } = toRuleSet(ALL_RULES);
    expect(toRuleSet(structuredClone(ALL_RULES)).version).toBe(version);
    expect(toRuleSet([RULES.A, RULES.B, { ...RULES.C, bufferBp: 251 }]).version).not.toBe(version);
    expect(toRuleSet([RULES.A, RULES.B]).version).not.toBe(version);
  });

  it('changes with the calculation engine', () => {
    expect(toRuleSet(ALL_RULES, 'calc-other').version).not.toBe(toRuleSet(ALL_RULES).version);
  });

  it.each([
    { interestRateBp: 10_001 },
    { rentShareBp: -1 },
    { bufferBp: 1.5 },
    { maxDtiMultiple: '0' },
    { minPerDependant: 'NaN' },
  ])('rejects %j', (change) => {
    expect(() => toRuleSet([{ ...RULES.A, ...change }])).toThrow();
  });
});
