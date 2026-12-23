'use client';

import type { LenderChange } from '@api/contracts';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatSavedAt } from '@/lib/format';
import { changeTitle, changedRules } from '@/lib/lender-draft';

interface Props {
  /** The list loads again when the rules change. */
  rulesVersion: string;
  /** Null when editing is locked or something else is open. */
  onUndo: ((change: LenderChange) => void) | null;
  busy: boolean;
}

export function LenderHistory({ rulesVersion, onUndo, busy }: Props) {
  const [changes, setChanges] = useState<LenderChange[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let isLatest = true;
    api.lenderHistory().then(
      (loaded) => {
        if (!isLatest) return;
        setChanges(loaded);
        setFailed(false);
      },
      () => isLatest && setFailed(true),
    );
    return () => void (isLatest = false);
  }, [rulesVersion]);

  return (
    <section aria-labelledby="history-title" className="mt-12">
      <h2 id="history-title" className="text-2xl font-bold tracking-tight">
        Recent changes
      </h2>
      {failed && <p className="mt-3 text-muted">The history can&rsquo;t be loaded right now.</p>}
      {!failed && changes?.length === 0 && <p className="mt-3 text-muted">No rule has been changed yet.</p>}
      {!failed && changes && changes.length > 0 && (
        <ol className="card mt-4 divide-y divide-line px-5">
          {changes.map((change) => (
            <li key={change.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 py-4">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-semibold break-words">{changeTitle(change)}</p>
                <p className="text-sm text-muted">{formatSavedAt(change.at)}</p>
                <ul className="mt-1.5">
                  {changedRules(change).map(({ label, from, to }) => (
                    <li key={label} className="break-words">
                      {label}: from {from} to {to}
                    </li>
                  ))}
                </ul>
              </div>
              {onUndo && change.canUndo && (
                <button
                  type="button"
                  disabled={busy}
                  className="btn btn-quiet -ml-3 px-3 sm:ml-0"
                  aria-label={`Undo: ${changeTitle(change)}`}
                  onClick={() => onUndo(change)}
                >
                  Undo
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
