'use client';

import type { FieldError, LenderChange, LenderRule, LenderRules } from '@api/contracts';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiFailure, api } from '@/lib/api';
import {
  EMPTY_LENDER,
  type Editing,
  LENDER_FIELDS,
  afterConflict,
  fromDescription,
  toLenderDraft,
  toLenderRequest,
} from '@/lib/lender-draft';
import { LenderDescription } from './lender-description';
import { LenderForm } from './lender-form';
import { LenderHistory } from './lender-history';
import { Problem } from './problem';
import { SiteHeader } from './site-header';

export function LenderAdmin() {
  const [rules, setRules] = useState<LenderRules | null>(null);
  // Kept in memory only, so closing or reloading the page locks editing again.
  const [password, setPassword] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Kept here so that closing the form does not lose the text.
  const [description, setDescription] = useState('');
  const [reading, setReading] = useState(false);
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
      if (editing?.described) setDescription('');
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

  /** AI only fills in the form. The person who checks it is the one who saves it. */
  async function describe(event: FormEvent) {
    event.preventDefault();
    if (password === null || reading) return;
    setReading(true);
    setProblem(null);
    setMessage('');
    try {
      const described = await api.describeLender(description.trim(), password);
      setRules(described.rules);
      setErrors([]);
      setEditing(fromDescription(described));
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : null;
      if (failure?.code === 'wrong_password') setPassword(null);
      setProblem(failure?.message ?? 'Something went wrong. Try again.');
    } finally {
      setReading(false);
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

  function undo({ id, before, after }: LenderChange) {
    if (!rules || password === null) return;
    const { name } = (before ?? after)!;
    void change(
      () => api.undoLenderChange(id, rules.rulesVersion, password),
      before ? `${name} is back to its earlier rules.` : `${name} is taken out again.`,
    );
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
    <>
      <SiteHeader current="/lenders" />
      <main className="mx-auto max-w-[70rem] px-4 pb-16 sm:px-8">
        <h1 className="mt-10 text-4xl font-bold tracking-tight">Lender rules</h1>
        <p className="mt-3 max-w-prose text-lg text-muted">
          Every amount in the calculator comes from these made-up rules. A change applies to new calculations.
          Saved scenarios keep the rules they were saved with.
        </p>

        <p ref={statusRef} role="status" tabIndex={-1} className="outline-none">
          {message && (
            <span className="mt-6 block border-l-4 border-brand bg-white px-5 py-4 font-semibold">
              {message}
            </span>
          )}
        </p>
        {!rules && !problem && <p className="mt-8 text-muted">Loading the rules…</p>}

        {!editing && <Problem text={problem} />}
        {rules && !editing && (
          <div className="mt-8">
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
              <LenderDescription
                text={description}
                reading={reading}
                names={rules.rules.map((rule) => rule.name)}
                onChange={setDescription}
                onSubmit={(event) => void describe(event)}
                onAdd={() => startEditing({ original: null, draft: EMPTY_LENDER })}
              />
            )}
          </div>
        )}

        {rules && (
          <ul className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {rules.rules.map((rule) =>
              editing?.original?.key === rule.key ? (
                <li key={rule.key} className="col-span-full">
                  {form}
                </li>
              ) : (
                <li key={rule.key} className="card p-5">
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
                        disabled={busy || reading}
                        className="btn btn-quiet px-3"
                        onClick={() => startEditing({ original: rule, draft: toLenderDraft(rule) })}
                      >
                        Edit<span className="sr-only"> {rule.name}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy || reading || rules.rules.length === 1}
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
        {rules && (
          <LenderHistory
            rulesVersion={rules.rulesVersion}
            onUndo={unlocked && !editing ? undo : null}
            busy={busy || reading}
          />
        )}
      </main>
    </>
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
      <p id="admin-password-help" className="basis-full">
        Enter the admin password to change, add or remove a lender.
      </p>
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
          aria-describedby="admin-password-help"
          className="mt-2 min-h-11 w-full rounded-md border border-field bg-white px-3"
        />
      </div>
      <button type="submit" disabled={busy || entered === ''} className="btn btn-outline">
        Unlock editing
      </button>
    </form>
  );
}
