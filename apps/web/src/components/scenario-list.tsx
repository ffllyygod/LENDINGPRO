'use client';

import type { ScenarioComparison as Comparison, ScenarioSummary } from '@api/contracts';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatMoney, formatSavedAt } from '@/lib/format';
import { ScenarioComparison } from './scenario-comparison';

interface Props {
  openId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}

/** A native modal dialog: the browser handles focus, Escape and focus return. */
export function ScenarioList({ openId, onOpen, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [scenarios, setScenarios] = useState<ScenarioSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The scenarios ticked for a comparison, or null while the list opens them instead. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
    api.listScenarios().then(setScenarios, (failure: Error) => setError(failure.message));
  }, []);

  async function compare([first, second]: string[]) {
    if (!first || !second) return;
    setLoading(true);
    setError(null);
    try {
      setComparison(await api.compareScenarios(first, second));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const toggle = (id: string) =>
    setChosen((ids) => (ids?.includes(id) ? ids.filter((one) => one !== id) : [...(ids ?? []), id]));

  const details = (scenario: ScenarioSummary) => (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold break-words group-hover:text-brand">{scenario.name}</span>
        <span className="mt-0.5 block text-sm text-muted">
          {scenario.id === openId ? 'Open now, saved ' : 'Saved '}
          {formatSavedAt(scenario.updatedAt)}
        </span>
      </span>
      <span className="font-semibold whitespace-nowrap">{formatMoney(scenario.highestMaximum)}</span>
    </>
  );

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => event.target === dialogRef.current && dialogRef.current.close()}
      aria-labelledby="scenario-list-title"
      className={`m-0 ml-auto h-dvh max-h-none w-full bg-white text-ink backdrop:bg-ink/40 ${comparison ? 'max-w-2xl' : 'max-w-md'}`}
    >
      <div className="min-h-full p-4 sm:p-6">
        <div className="flex items-center justify-between">
          <h2 id="scenario-list-title" className="text-xl font-bold">
            {comparison ? 'Compare scenarios' : 'Saved scenarios'}
          </h2>
          <button type="button" className="btn btn-quiet -mr-3" onClick={() => dialogRef.current?.close()}>
            Close
          </button>
        </div>

        <div aria-live="polite" className="mt-4">
          {error && <p className="mb-4 text-danger">{error}</p>}
          {!error && !scenarios && <p className="text-muted">Loading…</p>}
          {scenarios?.length === 0 && (
            <p className="text-muted">Nothing saved yet. Calculate a result, give it a name and save it.</p>
          )}
          {chosen && !comparison && (
            <p className="mb-4">
              {chosen.length === 2 ? 'Two chosen. Ready to compare.' : 'Choose two scenarios to compare.'}
            </p>
          )}
        </div>

        {comparison ? (
          <>
            <button type="button" className="link min-h-11" onClick={() => setComparison(null)}>
              Back to the list
            </button>
            <ScenarioComparison comparison={comparison} />
          </>
        ) : (
          scenarios &&
          scenarios.length > 0 && (
            <>
              {scenarios.length > 1 && (
                <div className="mb-4 flex flex-wrap gap-3">
                  {chosen && (
                    <button
                      type="button"
                      disabled={chosen.length !== 2 || loading}
                      className="btn btn-primary"
                      onClick={() => void compare(chosen)}
                    >
                      {loading ? 'Comparing…' : 'Compare'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn ${chosen ? 'btn-quiet' : 'btn-outline'}`}
                    onClick={() => setChosen(chosen ? null : [])}
                  >
                    {chosen ? 'Cancel' : 'Compare two'}
                  </button>
                </div>
              )}
              <ul className="divide-y divide-line border-y border-line">
                {scenarios.map((scenario) => (
                  <li key={scenario.id}>
                    {chosen ? (
                      <label className="group flex cursor-pointer items-baseline gap-3 py-4 hover:bg-wash has-disabled:cursor-not-allowed has-disabled:opacity-55">
                        <input
                          type="checkbox"
                          checked={chosen.includes(scenario.id)}
                          disabled={loading || (chosen.length === 2 && !chosen.includes(scenario.id))}
                          onChange={() => toggle(scenario.id)}
                          className="size-5 shrink-0 translate-y-0.5 accent-brand"
                        />
                        {details(scenario)}
                      </label>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          dialogRef.current?.close();
                          onOpen(scenario.id);
                        }}
                        className="group flex w-full items-baseline justify-between gap-4 py-4 text-left hover:bg-wash"
                      >
                        {details(scenario)}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )
        )}
        <p className="mt-5 text-sm text-muted">
          Scenarios stay with this browser. Clearing its cookies removes your access to them.
        </p>
      </div>
    </dialog>
  );
}
