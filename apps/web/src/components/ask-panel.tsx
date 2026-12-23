'use client';

import type { AskResponse, CalculationResponse } from '@api/contracts';
import { type FormEvent, Fragment, useEffect, useRef, useState } from 'react';
import { ApiFailure, api } from '@/lib/api';
import { previousQuestion, sameResults, starterQuestions } from '@/lib/ask';
import { Answer } from './answer';

interface Entry {
  id: number;
  question: string;
  /** The results on screen when it was asked. An answer never applies to others. */
  basis: CalculationResponse;
  answer: AskResponse | null;
  error: string | null;
}

interface Props {
  calculation: CalculationResponse;
  /** The form or the lender rules have moved on from the results on screen. */
  outdated: boolean;
  /** A save or another request is running. */
  busy: boolean;
  onUse: (variant: CalculationResponse) => void;
  onRulesChanged: (rulesVersion: string) => void;
}

export function AskPanel({ calculation, outdated, busy, onUse, onRulesChanged }: Props) {
  const [question, setQuestion] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const nextId = useRef(1);
  const leaving = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef<HTMLLIElement>(null);
  const starters = starterQuestions(calculation);
  const waiting = entries.some((entry) => !entry.answer && !entry.error);

  // Opening another scenario removes this panel, which cancels its question.
  useEffect(() => () => leaving.current?.abort(), []);

  // Show the start of the newest exchange, without moving the page itself.
  useEffect(() => {
    const thread = threadRef.current;
    const latest = latestRef.current;
    if (thread && latest) thread.scrollTo({ top: latest.offsetTop - thread.offsetTop });
  }, [entries]);

  async function ask(text: string) {
    const asked = text.trim();
    if (asked === '' || waiting || outdated) return;
    const id = nextId.current++;
    const finish = (result: Partial<Entry>) =>
      setEntries((all) => all.map((entry) => (entry.id === id ? { ...entry, ...result } : entry)));

    setEntries((all) => [...all, { id, question: asked, basis: calculation, answer: null, error: null }]);
    setQuestion('');
    leaving.current = new AbortController();
    const { signal } = leaving.current;
    try {
      const { inputs, rulesVersion } = calculation;
      const previous = previousQuestion(entries, calculation);
      const request = { question: asked, inputs, rulesVersion, ...(previous && { previous }) };
      finish({ answer: await api.ask(request, signal) });
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ApiFailure ? error : null;
      finish({ error: failure?.message ?? 'Something went wrong. Try again.' });
      setQuestion((current) => current || asked); // nothing typed is lost
      if (failure?.code === 'rules_changed') onRulesChanged(calculation.rulesVersion);
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };
  const suggest = (text: string) => {
    void ask(text);
    inputRef.current?.focus({ preventScroll: true });
  };

  return (
    <section
      aria-labelledby="ask-title"
      className="card flex flex-col xl:sticky xl:top-6 xl:max-h-[calc(100dvh-6rem)]"
    >
      <h2 id="ask-title" className="px-5 pt-5 text-xl font-bold tracking-tight">
        Ask about this scenario
      </h2>

      <div
        ref={threadRef}
        role="log"
        aria-label="Questions and answers"
        // Lets the keyboard scroll it, even while its buttons are disabled.
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto px-5"
      >
        {entries.length === 0 && (
          <div className="pt-2 pb-4">
            <p className="text-muted">Get the reason behind an amount, or test a change.</p>
            <Starters questions={starters.forwards} disabled={outdated} onAsk={suggest} />
            <h3 id="backwards-title" className="mt-5 font-bold">
              Work backwards from a loan amount
            </h3>
            <Starters
              questions={starters.backwards}
              labelledBy="backwards-title"
              disabled={outdated}
              onAsk={suggest}
            />
          </div>
        )}
        <ol className="divide-y divide-line">
          {entries.map((entry, index) => {
            const isLatest = index === entries.length - 1;
            const isCurrent = sameResults(entry.basis, calculation) && !outdated;
            const nextBasis = entries[index + 1]?.basis ?? calculation;
            return (
              <Fragment key={entry.id}>
                <li ref={isLatest ? latestRef : undefined} className="py-5">
                  <h3 className="font-bold break-words">
                    <span className="sr-only">You asked: </span>
                    {entry.question}
                  </h3>
                  {entry.answer && (
                    <Answer
                      answer={entry.answer}
                      canUse={isCurrent}
                      busy={busy}
                      canAsk={isLatest && !waiting && !outdated}
                      onUse={onUse}
                      onAsk={suggest}
                    />
                  )}
                  {entry.error && <p className="mt-2 border-l-4 border-danger pl-3">{entry.error}</p>}
                  {!entry.answer && !entry.error && <Waiting />}
                </li>
                {!sameResults(entry.basis, nextBasis) && (
                  <li className="bg-amber-wash px-3 py-2 text-sm text-amber">
                    The results on screen changed here. Answers above are for the earlier ones.
                  </li>
                )}
              </Fragment>
            );
          })}
        </ol>
      </div>

      <form onSubmit={submit} className="border-t border-line p-5">
        <label htmlFor="question" className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            id="question"
            rows={2}
            maxLength={1000}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void ask(question);
            }}
            placeholder="What if rent rose by $500 a month?"
            aria-describedby="question-note"
            className="min-h-11 w-full min-w-0 resize-none rounded-md border border-field bg-white px-3 py-2 placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={waiting || outdated || question.trim() === ''}
            className="btn btn-primary"
          >
            Ask
          </button>
        </div>
        <p id="question-note" className="mt-2 text-sm text-muted">
          {outdated
            ? 'Calculate again to ask about the new details.'
            : 'Your question goes to a free AI service, so leave out names and personal details. The form is not sent.'}
        </p>
      </form>
    </section>
  );
}

/** Free AI services are often busy for a few seconds, and the API then waits and tries again. */
function Waiting() {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), 4_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="mt-2 text-muted motion-safe:animate-pulse">
      {isSlow ? 'The free AI service is busy. Still trying…' : 'Running the calculator…'}
    </p>
  );
}

interface StartersProps {
  questions: string[];
  labelledBy?: string;
  disabled: boolean;
  onAsk: (question: string) => void;
}

const Starters = ({ questions, labelledBy, disabled, onAsk }: StartersProps) => (
  <ul aria-labelledby={labelledBy} className="mt-3 divide-y divide-line border-y border-line">
    {questions.map((question) => (
      <li key={question}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAsk(question)}
          className="min-h-11 w-full py-2.5 text-left font-semibold text-brand hover:underline disabled:cursor-not-allowed disabled:opacity-55"
        >
          {question}
        </button>
      </li>
    ))}
  </ul>
);
