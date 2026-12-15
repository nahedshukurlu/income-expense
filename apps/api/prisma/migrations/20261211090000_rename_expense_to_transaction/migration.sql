-- Rename the "Expense" table to "Transaction", keeping every row.
-- Hand-written: Prisma's generated diff would remove "Expense" and create an empty
-- "Transaction" table, losing all data.
ALTER TABLE "Expense" RENAME TO "Transaction";

-- Keep constraint and index names in step with Prisma's naming for the new model.
-- (Renaming the primary-key constraint also renames its index.)
ALTER TABLE "Transaction" RENAME CONSTRAINT "Expense_pkey" TO "Transaction_pkey";
ALTER TABLE "Transaction" RENAME CONSTRAINT "Expense_userId_fkey" TO "Transaction_userId_fkey";
ALTER TABLE "Transaction" RENAME CONSTRAINT "Expense_categoryId_userId_fkey" TO "Transaction_categoryId_userId_fkey";
ALTER TABLE "Transaction" RENAME CONSTRAINT "Expense_amountMinor_positive" TO "Transaction_amountMinor_positive";
ALTER INDEX "Expense_userId_spentAt_idx" RENAME TO "Transaction_userId_spentAt_idx";
ALTER INDEX "Expense_categoryId_idx" RENAME TO "Transaction_categoryId_idx";
