import type { CalculationResponse, InputField, LenderResult, ScenarioInputs } from '@api/contracts';
import { FIELD_GROUPS, FIELD_LABELS, hasPeriod, periodLabel } from '@/lib/draft';
import { explainLeaders, explainResult, limitName } from '@/lib/explain';
import { formatCents, formatMoney, formatPercent, formatYears } from '@/lib/format';

interface Props {
  title: string;
  calculation: CalculationResponse;
  /** The browser's own print command also works when results are out of date. */
  outdated: boolean;
}

const SUMMARY: [label: string, show: (result: LenderResult) => string][] = [
  ['Maximum borrowing', (result) => formatMoney(result.maximum)],
  ['Monthly repayment', (result) => formatCents(result.monthlyRepayment)],
  ['Limited by', limitName],
];
const BREAKDOWN: typeof SUMMARY = [
  ['Net income', (result) => formatMoney(result.netIncome)],
  ['Rent counted', (result) => formatMoney(result.countedRent)],
  ['Living expenses used', (result) => formatMoney(result.expensesUsed)],
  ['Loan repayments', (result) => formatMoney(result.existingRepayments)],
  ['Set aside for cards', (result) => formatMoney(result.cardCommitment)],
  ['Left each month', (result) => formatMoney(result.surplus)],
  ['Monthly budget limit', (result) => formatCents(result.servicingLimit)],
  ['Debt-to-income limit', (result) => formatCents(result.dtiLimitRaw)],
  ['Interest rate', (result) => formatPercent(result.interestRateBp)],
  ['Rate used to test the budget', (result) => formatPercent(result.assessmentRateBp)],
];

const PER_TABLE = 4;

const showInput = (inputs: ScenarioInputs, name: InputField, unit: string, money: boolean) => {
  if (name === 'termYears') return formatYears(inputs.termYears);
  if (name === 'dependants') return String(inputs.dependants);
  const counted = `${money ? formatMoney(String(inputs[name])) : String(inputs[name])} ${unit}`;
  const entered = hasPeriod(name) ? inputs.enteredAs?.[name] : undefined;
  return entered ? `${counted} (${formatMoney(entered.amount)} ${periodLabel(entered.per)})` : counted;
};

/** One page for up to four lenders. It replaces the app when printing or saving as a PDF. */
export function ClientReport({ title, calculation, outdated }: Props) {
  const { inputs, results, highestMaximum, leaderKeys } = calculation;
  // More than four columns would not fit across the page.
  const blocks = Array.from({ length: Math.ceil(results.length / PER_TABLE) }, (_, index) =>
    results.slice(index * PER_TABLE, (index + 1) * PER_TABLE),
  );

  return (
    <article className="hidden text-[0.8125rem] leading-snug print:block">
      <p className="text-muted">Borrowing estimate</p>
      <h1 className="text-2xl font-bold tracking-tight break-words">{title}</h1>
      {outdated && (
        <p className="mt-3 border-2 border-ink px-3 py-2 font-bold">
          Out of date. The client details or lender rules changed after this was calculated.
        </p>
      )}
      <p className="mt-4 text-base">
        {leaderKeys.length > 0 ? 'This client could borrow up to ' : 'This client could borrow '}
        <strong>{formatMoney(highestMaximum)}</strong>. {leaderKeys.length > 0 && explainLeaders(calculation)}
      </p>

      {blocks.map((block) => (
        <LenderTable
          key={block[0]!.lenderKey}
          results={block}
          columns={Math.min(results.length, PER_TABLE)}
        />
      ))}
      <ul className="mt-3 space-y-0.5">
        {results.map((result) => (
          <li key={result.lenderKey}>
            <strong>{result.lenderName}:</strong> {explainResult(result, inputs)}
          </li>
        ))}
      </ul>

      <h2 className="mt-5 mb-1.5 font-bold">Details used</h2>
      <dl className="grid grid-cols-2 gap-x-8">
        <Detail
          label={FIELD_LABELS.applicantType}
          value={inputs.applicantType === 'couple' ? 'Couple' : 'Single'}
        />
        {FIELD_GROUPS.flatMap((group) => group.fields).map(({ name, label, unit, money }) => (
          <Detail key={name} label={label} value={showInput(inputs, name, unit, money)} />
        ))}
      </dl>

      <p className="mt-6 border-t border-line pt-3 text-muted">
        Estimates only, using made-up lender rules. This is not a loan approval or financial advice.
      </p>
    </article>
  );
}

function LenderTable({ results, columns }: { results: LenderResult[]; columns: number }) {
  const rows = (items: typeof SUMMARY) =>
    items.map(([label, show]) => (
      <tr key={label} className="border-t border-line">
        <th scope="row" className="py-1.5 pr-3 font-normal text-muted">
          {label}
        </th>
        {results.map((result) => (
          <td key={result.lenderKey} className="py-1.5 pr-3 break-words">
            {show(result)}
          </td>
        ))}
      </tr>
    ));
  const empty = columns - results.length;

  return (
    <table className="mt-5 w-full table-fixed break-inside-avoid border-collapse text-left">
      <caption className="sr-only">Comparison by lender</caption>
      <thead>
        <tr>
          <td className="w-1/4" />
          {results.map((result) => (
            <th
              key={result.lenderKey}
              scope="col"
              className="pr-3 pb-1.5 align-bottom text-base font-bold break-words"
            >
              {result.lenderName}
            </th>
          ))}
          {/* Keeps a short last table aligned with the ones above it. */}
          {empty > 0 && <td colSpan={empty} />}
        </tr>
      </thead>
      <tbody className="[&_td]:font-semibold">{rows(SUMMARY)}</tbody>
      <tbody>
        <tr>
          <th scope="rowgroup" colSpan={columns + 1} className="pt-5 pb-1.5 font-bold">
            How each amount was worked out
          </th>
        </tr>
        {rows(BREAKDOWN)}
      </tbody>
    </table>
  );
}

const Detail = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3 border-t border-line py-1.5">
    <dt className="text-muted">{label}</dt>
    <dd>{value}</dd>
  </div>
);
