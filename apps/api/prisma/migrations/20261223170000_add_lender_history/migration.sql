-- CreateEnum
CREATE TYPE "LenderAction" AS ENUM ('add', 'edit', 'remove', 'undo');

-- CreateTable
CREATE TABLE "lender_change" (
    "id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" "LenderAction" NOT NULL,
    "lenderKey" VARCHAR(20) NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "lender_change_pkey" PRIMARY KEY ("id")
);

