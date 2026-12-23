'use client';

import type { FieldError, PayPeriod, PeriodField, ScenarioInputs } from '@api/contracts';
import { type FormEvent, type RefObject } from 'react';
import {
  type Draft,
  EMPTY_DRAFT,
  FIELD_GROUPS,
  FIELD_LABELS,
  type FieldName,
  hasPeriod,
  howCounted,
  periodLabel,
} from '@/lib/draft';
import { formatMoney } from '@/lib/format';
import { FieldHelp, NumberField } from './number-field';

interface Props {
  draft: Draft;
  /** What the API counted for this draft, or null until it has been calculated. */
  counted: ScenarioInputs | null;
  errors: FieldError[];
  busy: boolean;
  submitLabel: string;
  errorSummaryRef: RefObject<HTMLDivElement | null>;
  onChange: (name: FieldName, value: string) => void;
  onPeriodChange: (name: PeriodField, per: PayPeriod) => void;
  onSubmit: () => void;
}

/** Replaces a field's hint when its amount has to be converted. */
function convertedHint(name: PeriodField, draft: Draft, counted: ScenarioInputs | null): string | null {
  const rule = howCounted(name, draft.per[name]);
  if (rule === null || counted === null) return rule;
  return `Counted as ${formatMoney(counted[name])} ${periodLabel(EMPTY_DRAFT.per[name])}`;
}

export function InputsForm({
  draft,
  counted,
  errors,
  busy,
  submitLabel,
  errorSummaryRef,
  onChange,
  onPeriodChange,
  onSubmit,
}: Props) {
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
          className="my-6 border-l-4 border-danger bg-danger/5 px-5 py-4"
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
          className="border-line py-7 not-first-of-type:border-t lg:grid lg:grid-cols-[15rem_1fr] lg:gap-x-10 xl:max-2xl:grid-cols-[12rem_1fr] xl:max-2xl:gap-x-8"
        >
          {/* A floated legend can take part in the grid; a plain one cannot. */}
          <legend className="float-left mb-5 w-full lg:mb-0">
            <span className="block text-lg font-semibold">{group.title}</span>
            <span className="mt-1 block text-sm text-muted">{group.note}</span>
          </legend>
          <div className="clear-both grid grid-cols-1 gap-x-6 gap-y-6 min-[42rem]:grid-cols-2 lg:clear-none">
            {index === 0 && (
              <ApplicantType
                value={draft.applicantType}
                error={errorFor('applicantType')}
                onChange={(value) => onChange('applicantType', value)}
              />
            )}
            {group.fields.map((field) => {
              const { name } = field;
              const hint = (hasPeriod(name) && convertedHint(name, draft, counted)) || field.hint;
              return (
                <NumberField
                  key={name}
                  field={{ ...field, hint }}
                  value={draft[name]}
                  error={errorFor(name)}
                  onChange={(value) => onChange(name, value)}
                  {...(hasPeriod(name) && {
                    period: { value: draft.per[name], onChange: (per) => onPeriodChange(name, per) },
                  })}
                />
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="border-t border-line py-6 lg:pl-[17.5rem] xl:max-2xl:pl-[14rem]">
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
            className="flex min-h-12 items-center justify-center gap-2 rounded-md border border-field capitalize has-checked:border-brand has-checked:bg-brand has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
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
