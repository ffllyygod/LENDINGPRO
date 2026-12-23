import type { LenderResult } from '@api/contracts';
import { formatMoney } from '@/lib/format';

/** The largest limit on screen, so that every bar shares one scale. */
export const barScale = (results: LenderResult[]) =>
  Math.max(1, ...results.flatMap((result) => [Number(result.servicingLimit), Number(result.dtiLimit)]));

/**
 * The idea behind every result: a lender works out two limits and lends the
 * lower one. The lower bar is solid. Lengths only illustrate the API's figures.
 */
export function LimitBars({ result, scale }: { result: LenderResult; scale: number }) {
  const bars = [
    { type: 'servicing', label: 'Monthly budget', amount: result.servicingLimit },
    { type: 'dti', label: 'Debt-to-income', amount: result.dtiLimit },
  ] as const;

  return (
    <ul className="space-y-2.5 text-sm">
      {bars.map(({ type, label, amount }) => {
        const applies = result.limitsTied || result.limit === type;
        return (
          <li key={type}>
            <div className={`flex justify-between gap-2 ${applies ? 'font-semibold' : 'text-muted'}`}>
              <span>
                {label}
                {applies && <span className="sr-only"> (this limit applies)</span>}
              </span>
              <span>{formatMoney(amount.replace(/\.\d+$/, ''))}</span>
            </div>
            <div aria-hidden className="mt-1 h-2 rounded-sm bg-line/50">
              <div
                className={`h-full rounded-sm transition-[width] duration-500 motion-reduce:transition-none ${applies ? 'bg-cobalt' : 'bg-pale'}`}
                style={{ width: `${(Number(amount) / scale) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
