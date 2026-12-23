// Display only. Every amount arrives from the API already calculated.

const whole = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  maximumFractionDigits: 0,
});
const cents = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  minimumFractionDigits: 2,
});

const withMinus = (text: string) => text.replace('-', '\u2212');

/** "$5,660.01" */
export const formatCents = (amount: string) => withMinus(cents.format(Number(amount)));

/** "$935,000", or with cents when there are any. */
export const formatMoney = (amount: string) =>
  /\.0*[1-9]/.test(amount) ? formatCents(amount) : withMinus(whole.format(Number(amount)));

/** "+$47,000" or "\u2212$25,000" */
export const formatChange = (amount: string) => (Number(amount) > 0 ? '+' : '') + formatMoney(amount);

/** 589 becomes "5.89%", and 8000 becomes "80%". */
export const formatPercent = (basisPoints: number) =>
  `${basisPoints % 100 === 0 ? basisPoints / 100 : (basisPoints / 100).toFixed(2).replace(/0$/, '')}%`;

/** "A", "A and C", "A, B and C" */
export const formatList = (items: readonly string[]) =>
  new Intl.ListFormat('en-AU', { type: 'conjunction' }).format(items);

export const formatSavedAt = (iso: string) =>
  new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

export const formatYears = (years: number) => `${years} ${years === 1 ? 'year' : 'years'}`;
