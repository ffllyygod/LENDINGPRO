import { Decimal } from 'decimal.js';
import type { ScenarioInputs } from '../contracts.ts';

/**
 * Amounts that look like a mistake. They never stop a calculation, because an
 * unusual client is still a client.
 */
export function inputWarnings({ netMonthly, grossAnnual }: ScenarioInputs): string[] {
  const netAnnual = new Decimal(netMonthly).times(12);
  if (netAnnual.lte(grossAnnual)) return [];
  return [
    `Take-home pay adds up to ${dollars(netAnnual)} a year, which is more than the gross income of ${dollars(grossAnnual)}. Check both amounts.`,
  ];
}

const dollars = (amount: Decimal | string) =>
  `$${new Decimal(amount).toDecimalPlaces(0).toNumber().toLocaleString('en-AU')}`;
