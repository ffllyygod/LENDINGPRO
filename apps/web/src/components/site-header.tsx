import Link from 'next/link';
import type { ReactNode } from 'react';

const PAGES = [
  { href: '/', label: 'Calculator' },
  { href: '/lenders', label: 'Lender rules' },
];

/** The same bar on every page. Phones leave out the link to the page already open. */
export function SiteHeader({ current, children }: { current: '/' | '/lenders'; children?: ReactNode }) {
  return (
    <header className="on-dark bg-brand-deep text-white">
      <div className="mx-auto flex min-h-16 max-w-[92rem] flex-wrap items-center gap-x-1 px-4 py-2 sm:gap-x-6 sm:px-8">
        <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
          {/* Two limits, and the lower one decides. */}
          <svg aria-hidden viewBox="0 0 22 18" className="h-4.5 w-5.5">
            <rect y="1" width="22" height="6.5" rx="1.5" fill="currentColor" />
            <rect y="10.5" width="14" height="6.5" rx="1.5" className="fill-gold" />
          </svg>
          LendingPro
        </span>
        <div className="-mr-1.5 ml-auto flex flex-wrap items-center sm:mr-0 sm:ml-0 sm:flex-1">
          <nav aria-label="Pages" className="flex sm:gap-1">
            {PAGES.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={href === current ? 'page' : undefined}
                className="btn btn-dark px-1.5 max-sm:text-sm aria-[current=page]:bg-white/12 max-sm:aria-[current=page]:hidden sm:px-3"
              >
                {label}
              </Link>
            ))}
          </nav>
          {children && <div className="flex sm:ml-auto sm:gap-1">{children}</div>}
        </div>
      </div>
    </header>
  );
}
