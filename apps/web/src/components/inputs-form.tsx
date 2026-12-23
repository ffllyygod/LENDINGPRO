'use client';

import type { FieldError } from '@api/contracts';
import { type FormEvent, type RefObject } from 'react';
import { type Draft, FIELD_GROUPS, FIELD_LABELS, type FieldName } from '@/lib/draft';
import { FieldHelp, NumberField } from './number-field';

interface Props {
  draft: Draft;
  errors: FieldError[];
  busy: boolean;
  submitLabel: string;
  errorSummaryRef: RefObject<HTMLDivElement | null>;
  onChange: (name: FieldName, value: string) => void;
  onSubmit: () => void;
}

export function InputsForm({ draft, errors, busy, submitLabel, errorSummaryRef, onChange, onSubmit }: Props) {
  const errorFor = (name: string) => errors.find((error) => error.path === name)?.message;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Client details">
      {errors.length > 0 && (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          className="mb-8 border-l-4 border-danger bg-danger/5 px-5 py-4"
        >
          <p className="font-semibold">
            {errors.length === 1 ? 'One detail needs fixing' : `${errors.length} details need fixing`}
          </p>
          <ul className="mt-2 space-y-1">
            {errors.map((error) => (
              <li key={error.path}>
                <a href={`#${error.path}`} className="text-danger underline underline-offset-4">
                  {error.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {FIELD_GROUPS.map((group, index) => (
        <fieldset
          key={group.title}
          className="border-t border-line py-7 lg:grid lg:grid-cols-[15rem_1fr] lg:gap-x-10"
        >
          {/* A floated legend can take part in the grid; a plain one cannot. */}
          <legend className="float-left mb-5 w-full lg:mb-0">
            <span className="block text-lg font-semibold">{group.title}</span>
            <span className="mt-1 block text-sm text-muted">{group.note}</span>
          </legend>
          <div className="clear-both grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:clear-none">
            {index === 0 && (
              <ApplicantType
                value={draft.applicantType}
                error={errorFor('applicantType')}
                onChange={(value) => onChange('applicantType', value)}
              />
            )}
            {group.fields.map((field) => (
              <NumberField
                key={field.name}
                field={field}
                value={draft[field.name]}
                error={errorFor(field.name)}
                onChange={(value) => onChange(field.name, value)}
              />
            ))}
          </div>
        </fieldset>
      ))}

      <div className="border-t border-line pt-6 lg:pl-[17.5rem]">
        <button type="submit" disabled={busy} className="btn btn-primary w-full px-8 text-lg sm:w-auto">
          {busy ? 'Calculating\u2026' : submitLabel}
        </button>
      </div>
    </form>
  );
}

function ApplicantType({
  value,
  error,
  onChange,
}: {
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby="applicantType-label" aria-describedby="applicantType-help">
      <span id="applicantType-label" className="block font-semibold">
        {FIELD_LABELS.applicantType}
      </span>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(['single', 'couple'] as const).map((option, index) => (
          <label
            key={option}
            className="flex min-h-12 items-center justify-center gap-2 rounded-md border border-field capitalize has-checked:border-cobalt has-checked:bg-cobalt has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-cobalt"
          >
            <input
              id={index === 0 ? 'applicantType' : undefined}
              type="radio"
              name="applicantType"
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="size-4 accent-white outline-none"
            />
            {option}
          </label>
        ))}
      </div>
      <FieldHelp id="applicantType-help" hint="Who is applying for the loan" error={error} />
    </div>
  );
}
