-- Income, monthly savings and essential expenses ("Əsas xərclər").
-- Existing data is kept: every existing transaction and category becomes an EXPENSE.

-- 1. Transaction type ----------------------------------------------------------------
CREATE TYPE "TransactionType" AS ENUM ('EXPENSE', 'INCOME');

ALTER TABLE "Transaction"
  ADD COLUMN "type" "TransactionType" NOT NULL DEFAULT 'EXPENSE',
  -- Per-transaction override; NULL = use the category's value.
  ADD COLUMN "isEssential" BOOLEAN;

ALTER TABLE "Category"
  ADD COLUMN "type" "TransactionType" NOT NULL DEFAULT 'EXPENSE',
  ADD COLUMN "isEssential" BOOLEAN NOT NULL DEFAULT false;

-- Only expenses can be essential.
ALTER TABLE "Category" ADD CONSTRAINT "Category_income_not_essential"
  CHECK ("type" = 'EXPENSE' OR "isEssential" = false);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_income_not_essential"
  CHECK ("type" = 'EXPENSE' OR "isEssential" IS NULL);

-- 2. Category names are unique per user *and type* ("Hədiyyə" can be both) ------------
DROP INDEX "Category_userId_name_key";
CREATE UNIQUE INDEX "Category_userId_type_name_key" ON "Category"("userId", "type", "name");

-- 3. Deleting a user must cascade to categories and transactions in one statement.
--    RESTRICT is checked row by row (the cascade could hit a category before its
--    transactions are gone); NO ACTION is checked at the end of the statement.
--    Deleting a category that is still used keeps failing, as before.
ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_categoryId_userId_fkey";
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_categoryId_userId_fkey"
  FOREIGN KEY ("categoryId", "userId") REFERENCES "Category"("id", "userId")
  ON DELETE NO ACTION ON UPDATE CASCADE;

-- 4. Default data for existing users (new users get the same at signup) ----------------
-- Keep in sync with DEFAULT_EXPENSE_CATEGORIES / DEFAULT_INCOME_CATEGORIES in
-- packages/shared/src/categories.ts.

-- "Mənzil" and "Kommunal" are essential by default.
UPDATE "Category" SET "isEssential" = true
WHERE "type" = 'EXPENSE' AND "name" IN ('Mənzil', 'Kommunal');

-- New expense category "İpoteka və kredit" (essential), appended after the user's categories.
INSERT INTO "Category" ("id", "userId", "name", "avatar", "color", "type", "isEssential", "sortOrder")
SELECT 'c' || replace(gen_random_uuid()::text, '-', ''), u."id", 'İpoteka və kredit', '🏦', '#A16207',
       'EXPENSE', true,
       COALESCE((SELECT MAX(c."sortOrder") + 1 FROM "Category" c WHERE c."userId" = u."id"), 0)
FROM "User" u
ON CONFLICT ("userId", "type", "name") DO NOTHING;

-- Default income categories.
INSERT INTO "Category" ("id", "userId", "name", "avatar", "color", "type", "isEssential", "sortOrder")
SELECT 'c' || replace(gen_random_uuid()::text, '-', ''), u."id", d."name", d."avatar", d."color",
       'INCOME', false, d."sortOrder"
FROM "User" u
CROSS JOIN (VALUES
  ('Maaş', '💼', '#16A34A', 0),
  ('Freelance', '💻', '#3B82F6', 1),
  ('Bonus', '🎉', '#F59E0B', 2),
  ('Hədiyyə', '🎁', '#EC4899', 3),
  ('Faiz və investisiya', '📈', '#14B8A6', 4),
  ('Digər gəlir', '💰', '#84CC16', 5)
) AS d("name", "avatar", "color", "sortOrder")
ON CONFLICT ("userId", "type", "name") DO NOTHING;
