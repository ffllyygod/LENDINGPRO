import { type FieldInfo, groupThousands } from '@/lib/draft';

interface NumberFieldProps {
  field: Omit<FieldInfo, 'name'> & { name: string };
  value: string;
  error?: string;
  onChange: (value: string) => void;
}

export function NumberField({ field, value, error, onChange }: NumberFieldProps) {
  return (
    <div>
      <label htmlFor={field.name} className="block font-semibold">
        {field.label}
      </label>
      <div
        className={`mt-2 flex min-h-12 items-center rounded-md border bg-white px-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-cobalt ${error ? 'border-2 border-danger' : 'border-field'}`}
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
        <span id={`${field.name}-unit`} className="pl-2 text-sm text-muted">
          {field.unit}
        </span>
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
