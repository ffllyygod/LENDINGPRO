'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Status = 'checking' | 'waking' | 'ready' | 'down';

/** The free host sleeps when idle. Say so, instead of leaving people guessing. */
export function ServerStatus() {
  const [status, setStatus] = useState<Status>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const slow = setTimeout(() => active && setStatus('waking'), 2_000);
    api
      .health()
      .then(
        () => active && setStatus('ready'),
        () => active && setStatus('down'),
      )
      .finally(() => clearTimeout(slow));
    return () => {
      active = false;
      clearTimeout(slow);
    };
  }, [attempt]);

  return (
    <div role="status">
      {status === 'waking' && (
        <p className="mb-6 bg-amber-wash px-5 py-3 text-amber">
          The calculator is starting up. This can take about a minute after a quiet spell. You can fill in the
          form now.
        </p>
      )}
      {status === 'down' && (
        <p className="mb-6 bg-amber-wash px-5 py-3 text-amber">
          The calculator isn&rsquo;t answering.{' '}
          <button
            type="button"
            className="font-semibold underline underline-offset-4"
            onClick={() => {
              setStatus('checking');
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </button>
        </p>
      )}
    </div>
  );
}
