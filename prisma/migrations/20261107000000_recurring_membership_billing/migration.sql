-- AlterEnum
ALTER TYPE "SubscriptionStatus" ADD VALUE 'PAST_DUE';

-- AlterTable
ALTER TABLE "Subscription"
  ADD COLUMN "lastBilledAt" TIMESTAMP(3),
  ADD COLUMN "authorizationCode" TEXT,
  ADD COLUMN "authorizationReusable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cardBrand" TEXT,
  ADD COLUMN "cardLast4" TEXT,
  ADD COLUMN "cardExpMonth" TEXT,
  ADD COLUMN "cardExpYear" TEXT,
  ADD COLUMN "billingAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastBillingError" TEXT;