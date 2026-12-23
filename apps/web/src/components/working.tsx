import type { LenderResult, ScenarioInputs } from '@api/contracts';
import type { ReactNode } from 'react';
import { explainResult } from '@/lib/explain';
import { formatCents, formatMoney, formatPercent, formatYears } from '@/lib/format';

/** Every figure behind one lender's amount, in the order it is worked out. */
export function Working({ result, inputs }: { result: LenderResult; inputs: ScenarioInputs }) {
  const minimumApplies = result.expensesSource === 'minimum';
  return (
    <section
      id={`working-${result.lenderKey}`}
      aria-label={`How ${result.lenderName} gets to ${formatMoney(result.maximum)}`}
      className="border-t-2 border-brand pt-4"
    >
      <h3 className="font-semibold">{result.lenderName}</h3>
      <p className="mt-1 text-sm text-muted @3xl:min-h-15">{explainResult(result, inputs)}</p>

      <Part title="Monthly budget (servicing)">
        <Row label="Net income" amount={formatMoney(result.netIncome)} />
        <Row
          sign="+"
          label="Rent counted"
          note={`${formatPercent(result.rentShareBp)} of ${formatMoney(inputs.rentMonthly)}`}
          amount={formatMoney(result.countedRent)}
        />
        <Row
          sign="−"
          label="Living expenses"
          note={
            minimumApplies
              ? `Lender minimum. Client declared ${formatMoney(result.declaredExpenses)}`
              : `As declared. Lender minimum is ${formatMoney(result.minimumExpenses)}`
          }
          amount={formatMoney(result.expensesUsed)}
        />
        <Row sign="−" label="Loan repayments" amount={formatMoney(result.existingRepayments)} />
        <Row
          sign="−"
          label="Card commitment"
          note={`${formatPercent(result.cardCommitmentBp)} of ${formatMoney(inputs.cardLimits)} limits`}
          amount={formatMoney(result.cardCommitment)}
        />
        <Row total label="Left each month" amount={formatMoney(result.surplus)} />
        <Row
          label="Loan this can repay"
          note={`Tested at ${formatPercent(result.assessmentRateBp)}: the ${formatPercent(result.interestRateBp)} rate plus a safety buffer, over ${formatYears(inputs.termYears)}`}
          amount={formatCents(result.servicingLimit)}
          strong={result.limit === 'servicing' || result.limitsTied}
        />
      </Part>
      <Part title="Debt-to-income (DTI)">
        <Row
          label="Loan this allows"
          note={`${formatMoney(inputs.grossAnnual)} a year × ${result.maxDtiMultiple}, less ${formatMoney(inputs.loanBalances)} already owed${result.dtiLimitRaw.startsWith('-') ? `. That is ${formatMoney(result.dtiLimitRaw.slice(1))} over this limit` : ''}`}
          amount={formatCents(result.dtiLimit)}
          strong={result.limit === 'dti' || result.limitsTied}
        />
      </Part>
      <Part title="Result">
        <Row
          label="Maximum borrowing"
          note="The lower limit, rounded down to $1,000"
          amount={formatMoney(result.maximum)}
          strong
        />
        <Row
          label="Monthly repayment"
          note={`At the actual ${formatPercent(result.interestRateBp)} rate, without the buffer`}
          amount={formatCents(result.monthlyRepayment)}
        />
      </Part>
    </section>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <h4 className="mt-4 text-sm font-semibold text-brand">{title}</h4>
    <dl className="text-sm">{children}</dl>
  </>
);

interface RowProps {
  label: string;
  amount: string;
  note?: string;
  sign?: '+' | '−';
  total?: boolean;
  strong?: boolean;
}

function Row({ label, amount, note, sign, total, strong }: RowProps) {
  return (
    <div
      className={`grid grid-cols-[1fr_auto] gap-x-3 py-1.5 ${total ? 'border-t border-ink' : ''} ${total || strong ? 'font-semibold' : ''}`}
    >
      <dt>{label}</dt>
      <dd className="text-right">
        {sign && <span className="text-muted">{sign} </span>}
        {amount}
      </dd>
      {note && <dd className="col-span-2 text-[0.8125rem] font-normal text-muted">{note}</dd>}
    </div>
  );
}
