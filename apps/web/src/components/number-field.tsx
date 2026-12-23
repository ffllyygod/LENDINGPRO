import type { PayPeriod } from '@api/contracts';
import { type FieldInfo, PERIODS, groupThousands, periodLabel } from '@/lib/draft';

interface NumberFieldProps {
  field: Omit<FieldInfo, 'name'> & { name: string };
  value: string;
  error?: string;
  onChange: (value: string) => void;
  /** Marks a value that AI filled in, or one it left for the user. */
  tone?: 'found' | 'missing' | undefined;
  /** Lets the user say how often the amount is paid. */
  period?: { value: PayPeriod; onChange: (per: PayPeriod) => void };
}

const TONES = { found: 'border-2 border-brand', missing: 'border-2 border-gold' };

export function NumberField({ field, value, error, onChange, period, tone }: NumberFieldProps) {
  return (
    <div>
      <label htmlFor={field.name} className="block font-semibold">
        {field.label}
      </label>
      <div
        className={`mt-2 flex min-h-12 items-center rounded-md border bg-white px-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand ${error ? 'border-2 border-danger' : tone ? TONES[tone] : 'border-field'}`}
      >
        {field.money && (
          <span aria-hidden className="pr-1 text-muted">
            $
          </span>
        )}
        <input
          id={field.name}
          name={field.name}
          type="text"
          inputMode={field.money || field.unit === '%' ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => field.money && onChange(groupThousands(value))}
          aria-invalid={error !== undefined}
          aria-describedby={`${field.name}-unit ${field.name}-help`}
          className="min-w-0 flex-1 bg-transparent py-2 text-lg outline-none"
        />
        <span id={`${field.name}-unit`} className={period ? 'sr-only' : 'pl-2 text-sm text-muted'}>
          {period ? periodLabel(period.value) : field.unit}
        </span>
        {period && (
          <span className="relative -mr-3 ml-2 flex self-stretch border-l border-line">
            <select
              aria-label={`${field.label}: how often`}
              value={period.value}
              onChange={(event) => period.onChange(event.target.value as PayPeriod)}
              className="appearance-none rounded-r-md bg-wash py-2 pr-7 pl-2.5 hover:text-brand"
            >
              {PERIODS.map(({ value: per, label }) => (
                <option key={per} value={per}>
                  {label}
                </option>
              ))}
            </select>
            <svg
              aria-hidden
              viewBox="0 0 12 8"
              className="pointer-events-none absolute top-1/2 right-2 h-2 w-3 -translate-y-1/2 fill-none stroke-current stroke-2"
            >
              <path d="m1 1.5 5 5 5-5" />
            </svg>
          </span>
        )}
      </div>
      <FieldHelp id={`${field.name}-help`} hint={field.hint} error={error} />
    </div>
  );
}

export function FieldHelp({ id, hint, error }: { id: string; hint: string; error?: string }) {
  return (
    <p id={id} className={`mt-1.5 text-sm ${error ? 'font-semibold text-danger' : 'text-muted'}`}>
      {error ?? hint}
    </p>
  );
}
