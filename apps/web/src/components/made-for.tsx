import Image from 'next/image';

/** Says who set the assessment. The wording keeps the site from looking like their own product. */
export function MadeFor({ className = '' }: { className?: string }) {
  return (
    <div className={className}>
      <p className="text-sm">Built as a technical assessment for</p>
      <Image
        src="/outpro-global.png"
        alt="OutPro Global"
        width={276}
        height={114}
        unoptimized
        className="mt-2 h-auto w-36 rounded-md"
      />
    </div>
  );
}
