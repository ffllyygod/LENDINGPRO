import type { Metadata } from 'next';
import { Public_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public-sans' });

export const metadata: Metadata = {
  title: 'LendingPro: compare borrowing power',
  description: 'See how much three fictional lenders would lend to one household, and why.',
  robots: { index: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-AU" className={publicSans.variable}>
      <body>{children}</body>
    </html>
  );
}
