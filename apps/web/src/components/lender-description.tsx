import type { FormEvent } from 'react';

interface Props {
  text: string;
  reading: boolean;
  names: string[];
  onChange: (text: string) => void;
  onSubmit: (event: FormEvent) => void;
  onAdd: () => void;
}

export function LenderDescription({ text, reading, names, onChange, onSubmit, onAdd }: Props) {
  const examples = [
    'Add Harbour Bank at 5.79% with a 3% buffer. Count 90% of rent, and cap DTI at 6.5 times.',
    `Same as ${names[0]}, but call it Coral Mutual and make the rate 5.49%.`,
    `Change ${names.at(-1)}\u2019s buffer to 3%.`,
  ];
  return (
    <form onSubmit={onSubmit} aria-labelledby="describe-title" className="card p-5 sm:p-8">
      <h2 id="describe-title" className="text-xl font-bold tracking-tight">
        Add or change a lender
      </h2>
      <label htmlFor="description" className="mt-2 block text-muted">
        Describe it in your own words. AI fills in the form, then you check it and save.
      </label>
      <textarea
        id="description"
        rows={3}
        maxLength={1500}
        value={text}
        placeholder="Name, rate and any other rules"
        onChange={(event) => onChange(event.target.value)}
        aria-describedby="description-note"
        className="mt-3 w-full resize-y rounded-md border border-field bg-white px-3 py-2 text-lg placeholder:text-muted"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={reading || text.trim() === ''} className="btn btn-primary">
          {reading ? 'Reading\u2026' : 'Fill in the form'}
        </button>
        <button type="button" disabled={reading} className="btn btn-quiet max-sm:px-0" onClick={onAdd}>
          Add a lender by hand
        </button>
      </div>
      <p className="mt-5 text-sm text-muted">Or start from an example:</p>
      <ul className="mt-1">
        {examples.map((example) => (
          <li key={example}>
            <button
              type="button"
              disabled={reading}
              onClick={() => {
                onChange(example);
                document.getElementById('description')?.focus();
              }}
              className="min-h-11 py-1.5 text-left font-semibold text-brand hover:underline"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
      <p id="description-note" className="mt-3 text-sm text-muted">
        Your text and the lender names go to a free AI service. Nothing is saved until you press Save lender.
      </p>
    </form>
  );
}
