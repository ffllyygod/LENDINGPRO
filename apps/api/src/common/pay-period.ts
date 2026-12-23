import { Decimal } from 'decimal.js';
import type { EnteredAmount, PayPeriod, PeriodField } from '../contracts.ts';

export const PAY_PERIODS = ['week', 'fortnight', 'month', 'year'] as const satisfies readonly PayPeriod[];

/** The period each amount is calculated in. */
export const COUNTED_PER: Record<PeriodField, 'month' | 'year'> = {
  netMonthly: 'month',
  grossAnnual: 'year',
  rentMonthly: 'month',
  livingMonthly: 'month',
  repaymentsMonthly: 'month',
};
export const PERIOD_FIELDS = Object.keys(COUNTED_PER) as PeriodField[];

const PER_YEAR: Record<PayPeriod, number> = { week: 52, fortnight: 26, month: 12, year: 1 };

/** Converts through a full year, because a month is longer than four weeks. Rounds to the cent. */
export function convertPeriod({ amount, per }: EnteredAmount, to: PayPeriod): string {
  return new Decimal(amount).times(PER_YEAR[per]).div(PER_YEAR[to]).toDecimalPlaces(2).toFixed();
}
