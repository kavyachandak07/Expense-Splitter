ALTER TABLE "Expense" DROP CONSTRAINT "Expense_groupId_fkey";

ALTER TABLE "Expense" DROP CONSTRAINT "Expense_paidById_fkey";

DROP INDEX "Expense_groupId_idx";

ALTER TABLE "Expense" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'general',
ADD COLUMN     "createdByUserId" TEXT,
ADD COLUMN     "expenseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "splitType" DROP DEFAULT;

CREATE INDEX "Expense_groupId_expenseDate_idx" ON "Expense"("groupId", "expenseDate");

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
