import type { Metadata } from 'next';
import { LenderAdmin } from '@/components/lender-admin';

export const metadata: Metadata = { title: 'Lender rules: LendingPro' };

export default function LendersPage() {
  return <LenderAdmin />;
}
