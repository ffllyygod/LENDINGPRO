'use client';

import type { ScenarioSummary } from '@api/contracts';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatMoney, formatSavedAt } from '@/lib/format';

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

  useEffect(() => {
    dialogRef.current?.showModal();
    api.listScenarios().then(setScenarios, (failure: Error) => setError(failure.message));
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => event.target === dialogRef.current && dialogRef.current.close()}
      aria-labelledby="scenario-list-title"
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-white text-ink backdrop:bg-ink/40"
    >
      <div className="min-h-full p-6">
        <div className="flex items-center justify-between">
          <h2 id="scenario-list-title" className="text-xl font-bold">
            Saved scenarios
          </h2>
          <button type="button" className="btn btn-quiet -mr-3" onClick={() => dialogRef.current?.close()}>
            Close
          </button>
        </div>

        <div aria-live="polite" className="mt-4">
          {error && <p className="text-danger">{error}</p>}
          {!error && !scenarios && <p className="text-muted">Loading…</p>}
          {scenarios?.length === 0 && (
            <p className="text-muted">Nothing saved yet. Calculate a result, give it a name and save it.</p>
          )}
        </div>
        {scenarios && scenarios.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {scenarios.map((scenario) => (
              <li key={scenario.id}>
                <button
                  type="button"
                  onClick={() => {
                    dialogRef.current?.close();
                    onOpen(scenario.id);
                  }}
                  className="group flex w-full items-baseline justify-between gap-4 py-4 text-left hover:bg-wash"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold break-words group-hover:text-cobalt">
                      {scenario.name}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {scenario.id === openId ? 'Open now, saved ' : 'Saved '}
                      {formatSavedAt(scenario.updatedAt)}
                    </span>
                  </span>
                  <span className="font-semibold whitespace-nowrap">
                    {formatMoney(scenario.highestMaximum)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-5 text-sm text-muted">
          Scenarios stay with this browser. Clearing its cookies removes your access to them.
        </p>
      </div>
    </dialog>
  );
}
