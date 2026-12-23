import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';

/** The three fictional lenders from the brief. Rates and shares are basis points. */
const lenders = [
  {
    key: 'A',
    name: 'Lender A',
    sortOrder: 1,
    interestRateBp: 609,
    bufferBp: 300,
    rentShareBp: 8000,
    cardCommitmentBp: 300,
    minExpenseSingle: 2500,
    minExpenseCouple: 3700,
    minPerDependant: 900,
    maxDtiMultiple: 6,
  },
  {
    key: 'B',
    name: 'Lender B',
    sortOrder: 2,
    interestRateBp: 589,
    bufferBp: 300,
    rentShareBp: 7500,
    cardCommitmentBp: 380,
    minExpenseSingle: 2700,
    minExpenseCouple: 4000,
    minPerDependant: 1000,
    maxDtiMultiple: 7,
  },
  {
    key: 'C',
    name: 'Lender C',
    sortOrder: 3,
    interestRateBp: 629,
    bufferBp: 250,
    rentShareBp: 8500,
    cardCommitmentBp: 300,
    minExpenseSingle: 2400,
    minExpenseCouple: 3500,
    minPerDependant: 800,
    maxDtiMultiple: 6,
  },
];

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  // Fills an empty table only, so rules edited or removed later stay that way.
  const isEmpty = (await prisma.lender.count()) === 0;
  const { count } = isEmpty ? await prisma.lender.createMany({ data: lenders }) : { count: 0 };
  console.log(`Seeded ${count} new lender(s).`);
} finally {
  await prisma.$disconnect();
}
