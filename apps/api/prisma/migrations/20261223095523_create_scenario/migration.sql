-- CreateTable
CREATE TABLE "scenario" (
    "id" UUID NOT NULL,
    "ownerDigest" CHAR(64) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "inputs" JSONB NOT NULL,
    "rules" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scenario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scenario_ownerDigest_updatedAt_idx" ON "scenario"("ownerDigest", "updatedAt" DESC);
