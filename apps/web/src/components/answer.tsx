import type { AskResponse, CalculationResponse, Experiment, LenderEvidence } from '@api/contracts';
import { limitName } from '@/lib/explain';
import { formatChange, formatMoney } from '@/lib/format';

interface Props {
  answer: AskResponse;
  canUse: boolean;
  busy: boolean;
  canAsk: boolean;
  onUse: (variant: CalculationResponse) => void;
  onAsk: (question: string) => void;
}

export function Answer({ answer, canUse, busy, canAsk, onUse, onAsk }: Props) {
  const { variant, changes, lenders, experiments, notes, suggestions, trace } = answer;
  return (
    <div className="mt-2 space-y-3">
      {answer.answer.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      {experiments.length > 0 ? (
        <Experiments experiments={experiments} />
      ) : (
        lenders.length > 0 && <Evidence lenders={lenders} showChange={variant !== null} />
      )}
      {notes.map((note) => (
        <p key={note} className="text-sm text-muted">
          {note}
        </p>
      ))}

      {variant && changes.length > 0 && canUse && (
        <button type="button" disabled={busy} className="btn btn-outline" onClick={() => onUse(variant)}>
          Use these details
        </button>
      )}
      {canAsk && suggestions.length > 0 && (
        <ul className="space-y-1">
          {suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button type="button" className="link min-h-11 text-left" onClick={() => onAsk(suggestion)}>
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      )}

      {lenders.length > 0 && (
        <details className="text-sm text-muted">
          <summary className="min-h-6 font-semibold hover:text-cobalt">How this was checked</summary>
          <p className="mt-1.5">
            The AI chose the <code className="break-all">{trace.tool}</code> tool. Every amount and sentence
            above came from the calculator, not the AI.
          </p>
          <p className="mt-1.5 break-words">
            {trace.provider} model {trace.model}, {(trace.durationMs / 1000).toFixed(1)} seconds
            {trace.attempts > 1 && `, ${trace.attempts} attempts`}.
          </p>
        </details>
      )}
    </div>
  );
}

function Evidence({ lenders, showChange }: { lenders: LenderEvidence[]; showChange: boolean }) {
  return (
    <ul aria-label="Amounts behind this answer" className="rounded-md bg-wash px-3">
      {lenders.map((lender) => (
        <li
          key={lender.lenderKey}
          className="flex items-baseline justify-between gap-3 border-line py-2 not-first:border-t"
        >
          <span>
            <span className="block font-semibold">{lender.lenderName}</span>
            <span className="block text-sm text-muted">{limitName(lender)}</span>
          </span>
          <span className="text-right">
            <span className="block font-bold">{formatMoney(lender.maximum)}</span>
            {showChange && <Change amount={lender.change} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Each test has its name on one line and its amounts below, so it fits a narrow panel. */
function Experiments({ experiments }: { experiments: Experiment[] }) {
  const { lenders } = experiments[0]!;
  return (
    <div className="rounded-md bg-wash px-3">
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">How each change would move each lender&rsquo;s maximum</caption>
        <thead>
          <tr>
            {lenders.map((lender) => (
              <th key={lender.lenderKey} scope="col" className="py-2 pr-2 text-left font-semibold">
                {lender.lenderName}
              </th>
            ))}
          </tr>
        </thead>
        {experiments.map((experiment) => (
          <tbody key={experiment.label} className="border-t border-line">
            <tr>
              <th scope="rowgroup" colSpan={lenders.length} className="pt-2 text-left font-normal">
                {experiment.label}
              </th>
            </tr>
            <tr>
              {experiment.lenders.map((lender) => (
                <td key={lender.lenderKey} className="pr-2 pb-2">
                  <Change amount={lender.change} />
                </td>
              ))}
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** Direction is shown by the sign and words, not only by weight or colour. */
function Change({ amount }: { amount: string }) {
  if (Number(amount) === 0) return <span className="text-muted">No change</span>;
  return <span className="font-semibold text-cobalt">{formatChange(amount)}</span>;
}
