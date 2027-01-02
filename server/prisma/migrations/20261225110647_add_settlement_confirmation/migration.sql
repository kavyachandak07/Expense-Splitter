-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- AlterTable
ALTER TABLE "Settlement" ADD COLUMN     "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING',
ALTER COLUMN "settledAt" DROP NOT NULL,
ALTER COLUMN "settledAt" DROP DEFAULT;
