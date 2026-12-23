import type { FieldError } from '@api/contracts';
import { type FormEvent, useEffect, useRef } from 'react';
import { type Editing, LENDER_FIELDS, type LenderDraft, sourceOf } from '@/lib/lender-draft';
import { FieldHelp, NumberField } from './number-field';
import { Problem } from './problem';

/** What the AI did, above the form it filled in. */
function Reading({ described }: { described: NonNullable<Editing['described']> }) {
  const { notes, trace } = described;
  return (
    <div className="mt-4 border-l-4 border-gold bg-wash px-5 py-4">
      <p className="font-semibold">
        Filled in by AI from your description. Check every value before you save.
      </p>
      {notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-muted">
        Read by {trace.provider} in {(trace.durationMs / 1000).toFixed(1)} seconds.
      </p>
    </div>
  );
}

interface Props {
  editing: Editing;
  errors: FieldError[];
  problem: string | null;
  busy: boolean;
  onChange: (draft: LenderDraft) => void;
  onSubmit: (event: FormEvent) => void;
  onCancel: () => void;
}

export function LenderForm({ editing, errors, problem, busy, onChange, onSubmit, onCancel }: Props) {
  const { original, draft } = editing;
  const errorFor = (name: string) => errors.find((error) => error.path === name)?.message;
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);
  const title = original ? `Edit ${original.name}` : 'New lender';
  return (
    <form onSubmit={onSubmit} noValidate aria-label={title} className="card p-5 sm:p-8">
      <h2 className="text-xl font-bold break-words">{title}</h2>
      {editing.described && <Reading described={editing.described} />}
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
        {LENDER_FIELDS.map((field) => {
          const source = sourceOf(editing, field.name);
          const isMissing = source !== null && draft[field.name] === '';
          const isFound = source !== null && editing.described?.found[field.name] !== undefined;
          return (
            <NumberField
              key={field.name}
              field={source ? { ...field, hint: source } : field}
              value={draft[field.name]}
              error={errorFor(field.name)}
              tone={isMissing ? 'missing' : isFound ? 'found' : undefined}
              onChange={(value) => onChange({ ...draft, [field.name]: value })}
            />
          );
        })}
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
