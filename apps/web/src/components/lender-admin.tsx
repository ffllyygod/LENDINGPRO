'use client';

import type { FieldError, LenderRule, LenderRules } from '@api/contracts';
import Link from 'next/link';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiFailure, api } from '@/lib/api';
import {
  EMPTY_LENDER,
  type Editing,
  LENDER_FIELDS,
  type LenderDraft,
  afterConflict,
  toLenderDraft,
  toLenderRequest,
} from '@/lib/lender-draft';
import { FieldHelp, NumberField } from './number-field';

export function LenderAdmin() {
  const [rules, setRules] = useState<LenderRules | null>(null);
  // Kept in memory only, so closing or reloading the page locks editing again.
  const [password, setPassword] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    api.lenderRules().then(setRules, (failure: Error) => setProblem(failure.message));
  }, []);

  async function change(request: () => Promise<LenderRules>, done: string) {
    setBusy(true);
    setProblem(null);
    setErrors([]);
    setMessage('');
    try {
      setRules(await request());
      setEditing(null);
      setMessage(done);
      statusRef.current?.focus();
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : null;
      if (failure?.code === 'wrong_password') setPassword(null);
      if (failure && failure.fields.length > 0) {
        setErrors(failure.fields);
        document.getElementById(failure.fields[0]!.path)?.focus();
      } else {
        setProblem(failure?.message ?? 'Something went wrong. Try again.');
      }
      if (failure?.code === 'rules_changed' || failure?.code === 'not_found') {
        const latest = await api.lenderRules().catch(() => null);
        if (!latest) return;
        setRules(latest);
        if (!editing) return;
        const next = afterConflict(editing, latest.rules);
        setEditing(next.editing);
        if (next.message) setProblem(next.message);
      }
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!editing || !rules || password === null) return;
    const { original, draft } = editing;
    const body = toLenderRequest(draft, rules.rulesVersion);
    void change(
      () => (original ? api.updateLender(original.key, body, password) : api.addLender(body, password)),
      `${draft.name.trim()} is saved. New calculations use these rules.`,
    );
  }

  function remove({ key, name }: LenderRule) {
    if (!rules || password === null) return;
    if (!window.confirm(`Remove ${name}? It will no longer appear in new calculations.`)) return;
    void change(() => api.removeLender(key, rules.rulesVersion, password), `${name} is removed.`);
  }

  const startEditing = (next: Editing | null) => {
    setEditing(next);
    setErrors([]);
    setProblem(null);
    setMessage('');
  };
  const unlocked = password !== null;
  const form = editing && (
    <LenderForm
      key={editing.original?.key ?? 'new'}
      editing={editing}
      errors={errors}
      problem={problem}
      busy={busy}
      onChange={(draft) => setEditing({ ...editing, draft })}
      onSubmit={save}
      onCancel={() => startEditing(null)}
    />
  );

  return (
    <div className="mx-auto max-w-[70rem] px-4 pb-16 sm:px-8">
      <header className="flex min-h-18 items-center justify-between gap-3">
        <span className="text-lg font-bold tracking-tight">LendingPro</span>
        <Link href="/" className="btn btn-quiet -mr-3 px-3">
          Calculator
        </Link>
      </header>
      <main>
        <h1 className="mt-8 text-4xl font-bold tracking-tight">Lender rules</h1>
        <p className="mt-3 max-w-prose text-lg text-muted">
          Every amount in the calculator comes from these made-up rules. A change applies to new calculations.
          Saved scenarios keep the rules they were saved with.
        </p>

        <p ref={statusRef} role="status" tabIndex={-1} className="outline-none">
          {message && <span className="mt-6 block bg-wash px-5 py-4 font-semibold">{message}</span>}
        </p>
        {!rules && !problem && <p className="mt-8 text-muted">Loading the rules…</p>}

        {rules && (
          <ul className="mt-8 grid grid-cols-1 gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {rules.rules.map((rule) =>
              editing?.original?.key === rule.key ? (
                <li key={rule.key} className="col-span-full">
                  {form}
                </li>
              ) : (
                <li key={rule.key} className="border-t-2 border-cobalt pt-4">
                  <h2 className="text-xl font-bold break-words">{rule.name}</h2>
                  <dl className="mt-2 divide-y divide-line">
                    {LENDER_FIELDS.map(({ name, label, show }) => (
                      <div key={name} className="flex justify-between gap-4 py-2">
                        <dt className="text-muted">{label}</dt>
                        <dd className="font-semibold whitespace-nowrap">{show(rule)}</dd>
                      </div>
                    ))}
                  </dl>
                  {unlocked && !editing && (
                    <div className="mt-2 -ml-3 flex">
                      <button
                        type="button"
                        disabled={busy}
                        className="btn btn-quiet px-3"
                        onClick={() => startEditing({ original: rule, draft: toLenderDraft(rule) })}
                      >
                        Edit<span className="sr-only"> {rule.name}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy || rules.rules.length === 1}
                        className="btn btn-quiet px-3"
                        onClick={() => remove(rule)}
                      >
                        Remove<span className="sr-only"> {rule.name}</span>
                      </button>
                    </div>
                  )}
                </li>
              ),
            )}
            {editing?.original === null && <li className="col-span-full">{form}</li>}
          </ul>
        )}

        {!editing && <Problem text={problem} />}
        {rules && !editing && (
          <div className="mt-12 border-t border-line pt-6">
            {!rules.canEdit && <p className="text-muted">Editing is switched off on this server.</p>}
            {rules.canEdit && !unlocked && (
              <Unlock
                busy={busy}
                onUnlock={(entered) =>
                  void change(async () => {
                    const latest = await api.unlockLenders(entered);
                    setPassword(entered);
                    return latest;
                  }, 'Editing is unlocked until you leave this page.')
                }
              />
            )}
            {unlocked && (
              <button
                type="button"
                disabled={busy}
                className="btn btn-primary"
                onClick={() => startEditing({ original: null, draft: EMPTY_LENDER })}
              >
                Add a lender
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/** Shown beside the control that failed, and scrolled into view on small screens. */
function Problem({ text }: { text: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (text) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [text]);
  return (
    <div ref={ref} role="alert">
      {text && <p className="mt-6 border-l-4 border-danger bg-danger/5 px-5 py-4 font-semibold">{text}</p>}
    </div>
  );
}

function Unlock({ busy, onUnlock }: { busy: boolean; onUnlock: (password: string) => void }) {
  const [entered, setEntered] = useState('');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onUnlock(entered);
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="min-w-0 basis-full sm:basis-72">
        <label htmlFor="admin-password" className="block font-semibold">
          Admin password
        </label>
        <input
          id="admin-password"
          type="password"
          autoComplete="current-password"
          value={entered}
          onChange={(event) => setEntered(event.target.value)}
          className="mt-2 min-h-11 w-full rounded-md border border-field bg-white px-3"
        />
      </div>
      <button type="submit" disabled={busy || entered === ''} className="btn btn-outline">
        Unlock editing
      </button>
    </form>
  );
}

interface FormProps {
  editing: Editing;
  errors: FieldError[];
  problem: string | null;
  busy: boolean;
  onChange: (draft: LenderDraft) => void;
  onSubmit: (event: FormEvent) => void;
  onCancel: () => void;
}

function LenderForm({ editing, errors, problem, busy, onChange, onSubmit, onCancel }: FormProps) {
  const { original, draft } = editing;
  const errorFor = (name: string) => errors.find((error) => error.path === name)?.message;
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);
  const title = original ? `Edit ${original.name}` : 'New lender';
  return (
    <form onSubmit={onSubmit} noValidate aria-label={title} className="rounded-lg bg-wash p-5 sm:p-8">
      <h2 className="text-xl font-bold break-words">{title}</h2>
      <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <div className="col-span-full max-w-md">
          <label htmlFor="name" className="block font-semibold">
            Lender name
          </label>
          <input
            ref={nameRef}
            id="name"
            value={draft.name}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
            aria-invalid={errorFor('name') !== undefined}
            aria-describedby="name-help"
            className={`mt-2 min-h-12 w-full rounded-md bg-white px-3 text-lg ${errorFor('name') ? 'border-2 border-danger' : 'border border-field'}`}
          />
          <FieldHelp id="name-help" hint="Shown to brokers and clients" error={errorFor('name')} />
        </div>
        {LENDER_FIELDS.map((field) => (
          <NumberField
            key={field.name}
            field={field}
            value={draft[field.name]}
            error={errorFor(field.name)}
            onChange={(value) => onChange({ ...draft, [field.name]: value })}
          />
        ))}
      </div>
      <Problem text={problem} />
      <div className="mt-8 flex gap-3">
        <button type="submit" disabled={busy} className="btn btn-primary px-6">
          {busy ? 'Saving…' : 'Save lender'}
        </button>
        <button type="button" disabled={busy} className="btn btn-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
