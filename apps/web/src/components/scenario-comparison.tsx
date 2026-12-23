import type { ScenarioComparison as Comparison } from '@api/contracts';
import { type ReactNode, useEffect, useRef } from 'react';
import { FIELD_LABELS, showDetail } from '@/lib/draft';
import { formatChange, formatMoney } from '@/lib/format';

/** Each label sits above its amounts, so the table fits a phone without scrolling sideways. */
export function ScenarioComparison({ comparison }: { comparison: Comparison }) {
  const { first, second, lenders, inputs, highestChange, sameRules } = comparison;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const names = [first.name, second.name];
  return (
    <div className="mt-4">
      <h3 ref={headingRef} tabIndex={-1} className="text-lg font-bold break-words outline-none">
        {first.name} and {second.name}
      </h3>
      {!sameRules && (
        <p className="mt-3 bg-amber-wash px-4 py-3 text-amber">
          The lender rules changed between these two saves, so part of the difference may come from the rules.
        </p>
      )}

      <table className="mt-5 w-full table-fixed border-collapse text-left max-sm:text-sm">
        <caption className="pb-2 text-left text-base font-semibold">Maximum borrowing</caption>
        <Columns names={[...names, 'Difference']} />
        <Row label="Highest amount" columns={3}>
          <Cell strong>{formatMoney(first.calculation.highestMaximum)}</Cell>
          <Cell strong>{formatMoney(second.calculation.highestMaximum)}</Cell>
          <Difference amount={highestChange} />
        </Row>
        {lenders.map((lender) => (
          <Row key={lender.name} label={lender.name} columns={3}>
            {[lender.first, lender.second].map((amount, index) => (
              <Cell key={index}>{amount === null ? 'Not listed' : formatMoney(amount)}</Cell>
            ))}
            <Difference amount={lender.change} />
          </Row>
        ))}
      </table>

      {inputs.length === 0 ? (
        <p className="mt-8 text-muted">The client details are the same in both.</p>
      ) : (
        <table className="mt-8 w-full table-fixed border-collapse text-left">
          <caption className="pb-2 text-left font-semibold">Client details that differ</caption>
          <Columns names={names} />
          {inputs.map(({ field, from, to }) => (
            <Row key={field} label={FIELD_LABELS[field]} columns={2}>
              <Cell>{showDetail(field, from)}</Cell>
              <Cell>{showDetail(field, to)}</Cell>
            </Row>
          ))}
        </table>
      )}
    </div>
  );
}

const Columns = ({ names }: { names: string[] }) => (
  <thead>
    <tr className="align-bottom text-sm text-muted">
      {names.map((name, index) => (
        <th key={index} scope="col" className="pr-2 pb-2 font-normal break-words">
          {name}
        </th>
      ))}
    </tr>
  </thead>
);

const Row = ({ label, columns, children }: { label: string; columns: number; children: ReactNode }) => (
  <tbody className="border-t border-line">
    <tr>
      <th scope="rowgroup" colSpan={columns} className="pt-2.5 text-sm font-normal text-muted">
        {label}
      </th>
    </tr>
    <tr className="align-top">{children}</tr>
  </tbody>
);

const Cell = ({ strong = false, children }: { strong?: boolean; children: ReactNode }) => (
  <td className={`pr-2 pb-2.5 break-words ${strong ? 'font-bold sm:text-lg' : 'font-semibold'}`}>
    {children}
  </td>
);

function Difference({ amount }: { amount: string | null }) {
  if (amount === null) return <td className="pb-2.5 text-muted">Can&rsquo;t compare</td>;
  if (Number(amount) === 0) return <td className="pb-2.5 text-muted">No change</td>;
  return <td className="pb-2.5 font-semibold text-brand">{formatChange(amount)}</td>;
}
