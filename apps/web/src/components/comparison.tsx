'use client';

import type { CalculationResponse, LenderResult } from '@api/contracts';
import { type RefObject, useState } from 'react';
import { explainLeaders, limitName } from '@/lib/explain';
import { formatCents, formatMoney } from '@/lib/format';
import { LimitBars, barScale } from './limit-bars';
import { Working } from './working';

/**
 * The table appears when its container, not the screen, has room for every
 * lender. Otherwise each lender becomes a compact row. Tailwind needs whole
 * class names, so each case is written out.
 */
const LAYOUTS = {
  upToThree: {
    table: '@3xl:table',
    list: '@3xl:hidden',
    grid: '@3xl:grid',
    stacked: '@max-3xl:space-y-10',
    cell: '@3xl:px-5',
  },
  four: {
    table: '@4xl:table',
    list: '@4xl:hidden',
    grid: '@4xl:grid',
    stacked: '@max-4xl:space-y-10',
    cell: '@4xl:px-5',
  },
  more: { table: '', list: '', grid: '', stacked: 'space-y-10', cell: '' },
};
const layoutFor = (lenders: number) => LAYOUTS[lenders <= 3 ? 'upToThree' : lenders === 4 ? 'four' : 'more'];

interface Props {
  calculation: CalculationResponse;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function Comparison({ calculation, headingRef }: Props) {
  const { results, leaderKeys, highestMaximum, inputs } = calculation;
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const scale = barScale(results);
  const layout = layoutFor(results.length);
  const hasLeader = leaderKeys.length > 0;

  const leaderLabel = (result: LenderResult) => {
    if (!leaderKeys.includes(result.lenderKey)) return null;
    return leaderKeys.length > 1 ? 'Equal highest' : 'Highest';
  };
  // The best offer's column is tinted from top to bottom.
  const column = ({ lenderKey }: LenderResult) => (leaderKeys.includes(lenderKey) ? 'bg-wash' : '');
  const toggle = (key: string) =>
    setOpenKeys((keys) => (keys.includes(key) ? keys.filter((open) => open !== key) : [...keys, key]));
  const allOpen = openKeys.length === results.length;

  const workingButton = (result: LenderResult) => {
    const isOpen = openKeys.includes(result.lenderKey);
    return (
      <button
        type="button"
        onClick={() => toggle(result.lenderKey)}
        aria-expanded={isOpen}
        aria-controls={isOpen ? `working-${result.lenderKey}` : undefined}
        className="link min-h-11 text-left"
      >
        {isOpen ? 'Hide' : 'Show'} working<span className="sr-only"> for {result.lenderName}</span>
      </button>
    );
  };

  // One label column, then one equal column per lender. Wide enough for four.
  const columns = { gridTemplateColumns: `10rem repeat(${results.length}, minmax(0, 1fr))` };

  return (
    <>
      <div className="bg-brand-deep px-4 py-7 text-white sm:px-8">
        <h2 ref={headingRef} tabIndex={-1} className="outline-none">
          <span className="block text-lg text-white/80">
            {hasLeader ? 'This client could borrow up to' : 'This client could borrow'}
          </span>
          {/* Billions would not fit on a phone at the usual size. */}
          <span
            className={`mt-1 block font-bold tracking-tight sm:text-6xl ${formatMoney(highestMaximum).length > 11 ? 'text-[2rem]' : 'text-5xl'}`}
          >
            {formatMoney(highestMaximum)}
          </span>
        </h2>
        <p className="mt-3 max-w-prose text-lg">{explainLeaders(calculation)}</p>
      </div>

      <div className="px-4 sm:px-8">
        <div className="@container">
          <table className={`mt-6 hidden w-full table-fixed border-collapse text-left ${layout.table}`}>
            <caption className="sr-only">Borrowing power by lender</caption>
            <colgroup>
              <col className="w-40" />
              {results.map((result) => (
                <col key={result.lenderKey} />
              ))}
            </colgroup>
            <thead>
              <tr className="align-bottom">
                <td />
                {results.map((result) => (
                  <th
                    key={result.lenderKey}
                    scope="col"
                    className={`rounded-t-md px-5 pt-3 pb-1 font-semibold ${column(result)}`}
                  >
                    {result.lenderName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="[&_td]:px-5 [&_th]:font-normal [&_th]:text-muted">
              <tr className="align-top">
                <th scope="row" className="pt-2">
                  Maximum borrowing
                </th>
                {results.map((result) => (
                  <td key={result.lenderKey} className={`pb-5 ${column(result)}`}>
                    <span className="block text-[1.75rem] leading-tight font-bold tracking-tight">
                      {formatMoney(result.maximum)}
                    </span>
                    {leaderLabel(result) && (
                      <span className="mt-1.5 inline-block rounded-sm bg-gold px-2 py-0.5 text-sm font-semibold text-ink">
                        {leaderLabel(result)}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-line">
                <th scope="row" className="py-3.5">
                  Monthly repayment
                </th>
                {results.map((result) => (
                  <td key={result.lenderKey} className={`py-3.5 text-lg ${column(result)}`}>
                    {formatCents(result.monthlyRepayment)}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-line">
                <th scope="row" className="py-3.5">
                  Limited by
                </th>
                {results.map((result) => (
                  <td key={result.lenderKey} className={`py-3.5 text-lg ${column(result)}`}>
                    {limitName(result)}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-line align-top">
                <th scope="row" className="py-4 pr-2">
                  Two limits
                  <span className="mt-1 block text-sm">Lenders use the lower one</span>
                </th>
                {results.map((result) => (
                  <td key={result.lenderKey} className={`py-4 ${column(result)}`}>
                    <LimitBars result={result} scale={scale} />
                    <div className="mt-2">{workingButton(result)}</div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>

          <ul className={`mt-7 divide-y divide-line border-y border-line ${layout.list}`}>
            {results.map((result) => (
              <li key={result.lenderKey} className="pt-3 pb-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{result.lenderName}</span>
                  <span className="text-2xl font-bold tracking-tight">{formatMoney(result.maximum)}</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>
                    {leaderLabel(result) && (
                      <span className="rounded-sm bg-gold px-1.5 font-semibold">{leaderLabel(result)}</span>
                    )}
                  </span>
                  <span>{formatCents(result.monthlyRepayment)} a month</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  {workingButton(result)}
                  <span className="text-right text-muted">{limitName(result)}</span>
                </div>
              </li>
            ))}
          </ul>

          {/* On wide screens each lender's working sits under its own column. */}
          {openKeys.length > 0 && (
            <div className={`mt-6 ${layout.stacked} ${layout.grid}`} style={columns}>
              <div className={`hidden text-sm ${layout.grid}`}>
                <button
                  type="button"
                  className="link min-h-6 self-start justify-self-start"
                  onClick={() => setOpenKeys(allOpen ? [] : results.map((r) => r.lenderKey))}
                >
                  {allOpen ? 'Hide all' : 'Show all lenders'}
                </button>
              </div>
              {results.map((result, index) =>
                openKeys.includes(result.lenderKey) ? (
                  <div key={result.lenderKey} className={layout.cell} style={{ gridColumn: index + 2 }}>
                    <div className={`mb-5 ${layout.list}`}>
                      <LimitBars result={result} scale={scale} />
                    </div>
                    <Working result={result} inputs={inputs} />
                  </div>
                ) : null,
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
