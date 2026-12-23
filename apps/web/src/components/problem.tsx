import { useEffect, useRef } from 'react';

/** Shown beside the control that failed, and scrolled into view on small screens. */
export function Problem({ text }: { text: string | null }) {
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
