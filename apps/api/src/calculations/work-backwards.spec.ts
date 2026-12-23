import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { ALL_RULES, CASE_1, CASE_2, CASE_3, RULES } from '../../test/fixtures.ts';
import type { ScenarioInputs } from '../contracts.ts';
import { calculateLender } from './calculate.ts';
import { SOLVABLE, workBackwards } from './work-backwards.ts';

const million = new Decimal(1_000_000);
const maximum = (inputs: ScenarioInputs, rule = RULES.B) => Number(calculateLender(inputs, rule).maximum);

describe('workBackwards', () => {
  it('finds the income for $1 million, which a separate Python calculator agrees with', () => {
    const needs = ALL_RULES.map((rule) =>
      workBackwards(CASE_2, rule, million, 'income').needs.map((need) => [need.needed, need.isEnough]),
    );
    expect(needs).toEqual([
      // They have $12,800 net a month and $160,000 gross a year now.
      [
        ['12792', true],
        ['170834', false],
      ],
      [
        ['13388', false],
        ['146429', true],
      ],
      [
        ['12056', true],
        ['170834', false],
      ],
    ]);
  });

  it.each(
    ALL_RULES.flatMap((rule) => [CASE_1, CASE_2, CASE_3].map((inputs) => [rule.name, rule, inputs] as const)),
  )('gives %s exactly enough income: one dollar less is not', (_name, rule, inputs) => {
    for (const target of [250_000, 950_500, 1_234_000]) {
      const { needs } = workBackwards(inputs, rule, new Decimal(target), 'income');
      const [net, gross] = needs.map((need) => Number(need.needed));
      const offer = (netMonthly: number, grossAnnual: number) =>
        maximum({ ...inputs, netMonthly: String(netMonthly), grossAnnual: String(grossAnnual) }, rule);
      expect(offer(net!, gross!)).toBeGreaterThanOrEqual(target);
      expect(offer(net! - 1, gross!)).toBeLessThan(target);
      expect(offer(net!, gross! - 1)).toBeLessThan(target);
    }
  });

  it('finds the most a cost can be', () => {
    const [need] = workBackwards(CASE_2, RULES.B, new Decimal(950_000), 'cardLimits').needs;
    const at = (cardLimits: number) => maximum({ ...CASE_2, cardLimits: String(cardLimits) });
    expect(at(Number(need!.needed))).toBe(950_000);
    expect(at(Number(need!.needed) + 1)).toBe(949_000);
    expect(Number(need!.change)).toBeLessThan(0);
  });

  it('says when one detail cannot get there alone', () => {
    // Lender A is limited by gross income, so spending less changes nothing.
    const { needs, reachesNow } = workBackwards(CASE_2, RULES.A, million, 'livingMonthly');
    expect([needs[0]!.needed, needs[0]!.change, reachesNow]).toEqual([null, null, false]);
  });

  it('asks for no change when the lender already offers enough', () => {
    const { needs, reachesNow } = workBackwards(CASE_2, RULES.A, new Decimal(900_000), 'income');
    expect(reachesNow).toBe(true);
    expect(needs.map((need) => need.change)).toEqual([null, null]);
  });

  it('stays fast enough for 20 lenders', () => {
    const startedAt = performance.now();
    for (let count = 0; count < 20; count++) workBackwards(CASE_2, RULES.B, million, SOLVABLE[0]);
    expect(performance.now() - startedAt).toBeLessThan(2_000);
  });
});
