-- Rename Expense.note to Expense.description, keeping existing data.
-- Hand-written: Prisma's generated diff would remove the old column and create a new
-- empty one, losing every value.
ALTER TABLE "Expense" RENAME COLUMN "note" TO "description";

-- Allow longer descriptions (was VARCHAR(200)). Widening a varchar keeps all data.
ALTER TABLE "Expense" ALTER COLUMN "description" TYPE VARCHAR(500);

-- An empty description is stored as NULL.
UPDATE "Expense" SET "description" = NULL WHERE btrim("description") = '';
