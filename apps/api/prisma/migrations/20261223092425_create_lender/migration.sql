-- CreateTable
CREATE TABLE "lender" (
    "key" VARCHAR(20) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "interestRateBp" INTEGER NOT NULL,
    "bufferBp" INTEGER NOT NULL,
    "rentShareBp" INTEGER NOT NULL,
    "cardCommitmentBp" INTEGER NOT NULL,
    "minExpenseSingle" DECIMAL(11,2) NOT NULL,
    "minExpenseCouple" DECIMAL(11,2) NOT NULL,
    "minPerDependant" DECIMAL(11,2) NOT NULL,
    "maxDtiMultiple" DECIMAL(5,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lender_pkey" PRIMARY KEY ("key")
);

-- Prisma cannot express CHECK constraints, so these are written by hand.
-- They stop a bad rule from being stored, whichever tool writes it.
ALTER TABLE "lender"
    ADD CONSTRAINT "lender_rates_check" CHECK (
        "interestRateBp" BETWEEN 0 AND 10000 AND "bufferBp" BETWEEN 0 AND 10000
    ),
    ADD CONSTRAINT "lender_shares_check" CHECK (
        "rentShareBp" BETWEEN 0 AND 10000 AND "cardCommitmentBp" BETWEEN 0 AND 10000
    ),
    ADD CONSTRAINT "lender_minimums_check" CHECK (
        "minExpenseSingle" >= 0 AND "minExpenseCouple" >= 0 AND "minPerDependant" >= 0
    ),
    ADD CONSTRAINT "lender_dti_check" CHECK ("maxDtiMultiple" > 0);
