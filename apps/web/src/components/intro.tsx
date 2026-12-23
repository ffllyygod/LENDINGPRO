import { type Draft, SAMPLES } from '@/lib/draft';
import { MadeFor } from './made-for';

interface Props {
  busy: boolean;
  onStart: (draft: Draft, title: string) => void;
}

/** Shown until the first calculation. */
export function Intro({ busy, onStart }: Props) {
  return (
    <div className="on-dark bg-brand-deep pt-8 pb-24 text-white sm:pt-12">
      <div className="relative mx-auto max-w-[70rem] px-4 sm:px-8">
        <MadeFor className="absolute top-1 right-8 text-white/80 max-lg:hidden" />
        <h1 className="max-w-2xl text-4xl font-bold tracking-tight text-balance sm:text-5xl">
          How much can your client borrow?
        </h1>
        <p className="mt-4 max-w-prose text-lg text-white/80">
          Enter one household to see what each lender would offer, and the reason behind every amount.
        </p>
        <p className="mt-7">Start with an example, or fill in the form.</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {SAMPLES.map((sample) => (
            <li key={sample.label}>
              <button
                type="button"
                disabled={busy}
                className="btn btn-dark border border-white/45 text-left"
                onClick={() => onStart(sample.draft, sample.label)}
              >
                {sample.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
