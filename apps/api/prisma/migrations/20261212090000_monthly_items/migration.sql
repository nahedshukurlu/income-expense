-- Month-based income and fixed monthly expenses ("Aylıq").
--
-- 1. New tables MonthlyItem, MonthlyItemAmount (amount history), MonthlyItemOverride
--    (single-month exceptions). They cascade with the user.
-- 2. Every existing INCOME transaction becomes a one-time monthly item (its month in the
--    user's timezone, same category and amount; title = description or category name).
--    Counts and sums are verified before the income transactions are removed.
-- 3. Transactions become day-level expenses only: the "type" column is dropped.

-- 1. Tables ---------------------------------------------------------------------------
CREATE TABLE "MonthlyItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "categoryId" TEXT NOT NULL,
    "title" VARCHAR(60) NOT NULL,
    "isEssential" BOOLEAN NOT NULL DEFAULT false,
    "startMonth" VARCHAR(7) NOT NULL,
    "endMonth" VARCHAR(7),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MonthlyItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MonthlyItem_startMonth_format" CHECK ("startMonth" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    CONSTRAINT "MonthlyItem_endMonth_format" CHECK ("endMonth" IS NULL OR "endMonth" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    CONSTRAINT "MonthlyItem_end_after_start" CHECK ("endMonth" IS NULL OR "endMonth" >= "startMonth"),
    CONSTRAINT "MonthlyItem_income_not_essential" CHECK ("type" = 'EXPENSE' OR "isEssential" = false)
);

CREATE TABLE "MonthlyItemAmount" (
    "id" TEXT NOT NULL,
    "monthlyItemId" TEXT NOT NULL,
    "effectiveFrom" VARCHAR(7) NOT NULL,
    "amountMinor" INTEGER NOT NULL,

    CONSTRAINT "MonthlyItemAmount_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MonthlyItemAmount_effectiveFrom_format" CHECK ("effectiveFrom" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    CONSTRAINT "MonthlyItemAmount_amountMinor_positive" CHECK ("amountMinor" > 0)
);

CREATE TABLE "MonthlyItemOverride" (
    "id" TEXT NOT NULL,
    "monthlyItemId" TEXT NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "amountMinor" INTEGER,
    "isSkipped" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "MonthlyItemOverride_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MonthlyItemOverride_month_format" CHECK ("month" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    CONSTRAINT "MonthlyItemOverride_amountMinor_positive" CHECK ("amountMinor" IS NULL OR "amountMinor" > 0)
);

CREATE INDEX "MonthlyItem_userId_idx" ON "MonthlyItem"("userId");
CREATE INDEX "MonthlyItem_categoryId_idx" ON "MonthlyItem"("categoryId");
CREATE UNIQUE INDEX "MonthlyItemAmount_monthlyItemId_effectiveFrom_key" ON "MonthlyItemAmount"("monthlyItemId", "effectiveFrom");
CREATE UNIQUE INDEX "MonthlyItemOverride_monthlyItemId_month_key" ON "MonthlyItemOverride"("monthlyItemId", "month");

ALTER TABLE "MonthlyItem" ADD CONSTRAINT "MonthlyItem_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- NO ACTION (checked at the end of the statement) so deleting a user cascades to both
-- categories and items; deleting a category that is still used fails, as for transactions.
ALTER TABLE "MonthlyItem" ADD CONSTRAINT "MonthlyItem_categoryId_userId_fkey"
  FOREIGN KEY ("categoryId", "userId") REFERENCES "Category"("id", "userId") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "MonthlyItemAmount" ADD CONSTRAINT "MonthlyItemAmount_monthlyItemId_fkey"
  FOREIGN KEY ("monthlyItemId") REFERENCES "MonthlyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MonthlyItemOverride" ADD CONSTRAINT "MonthlyItemOverride_monthlyItemId_fkey"
  FOREIGN KEY ("monthlyItemId") REFERENCES "MonthlyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Income transactions → one-time monthly items --------------------------------------
DO $$
DECLARE
  income_count  integer;
  income_sum    bigint;
  item_count    integer;
  item_sum      bigint;
  month_errors  integer;
BEGIN
  SELECT COUNT(*), COALESCE(SUM("amountMinor"), 0) INTO income_count, income_sum
  FROM "Transaction" WHERE "type" = 'INCOME';

  -- Ids are derived from the transaction id ('m…' item, 'a…' amount) so the mapping is checkable.
  INSERT INTO "MonthlyItem" ("id", "userId", "type", "categoryId", "title", "isEssential",
                             "startMonth", "endMonth", "createdAt", "updatedAt")
  SELECT 'm' || t."id", t."userId", 'INCOME', t."categoryId",
         left(COALESCE(NULLIF(btrim(regexp_replace(t."description", '\s+', ' ', 'g')), ''), c."name"), 60),
         false,
         to_char(t."spentAt" AT TIME ZONE u."timezone", 'YYYY-MM'),
         to_char(t."spentAt" AT TIME ZONE u."timezone", 'YYYY-MM'),
         t."createdAt", t."updatedAt"
  FROM "Transaction" t
  JOIN "Category" c ON c."id" = t."categoryId"
  JOIN "User" u ON u."id" = t."userId"
  WHERE t."type" = 'INCOME';

  INSERT INTO "MonthlyItemAmount" ("id", "monthlyItemId", "effectiveFrom", "amountMinor")
  SELECT 'a' || t."id", 'm' || t."id", i."startMonth", t."amountMinor"
  FROM "Transaction" t
  JOIN "MonthlyItem" i ON i."id" = 'm' || t."id"
  WHERE t."type" = 'INCOME';

  -- Verify: one item (and one amount) per income transaction, same total, right month.
  SELECT COUNT(*), COALESCE(SUM(a."amountMinor"), 0) INTO item_count, item_sum
  FROM "MonthlyItem" i JOIN "MonthlyItemAmount" a ON a."monthlyItemId" = i."id";

  SELECT COUNT(*) INTO month_errors
  FROM "Transaction" t
  JOIN "User" u ON u."id" = t."userId"
  LEFT JOIN "MonthlyItem" i ON i."id" = 'm' || t."id"
  WHERE t."type" = 'INCOME'
    AND (i."id" IS NULL
         OR i."startMonth" <> to_char(t."spentAt" AT TIME ZONE u."timezone", 'YYYY-MM')
         OR i."endMonth" <> i."startMonth"
         OR i."categoryId" <> t."categoryId");

  IF item_count <> income_count OR item_sum <> income_sum OR month_errors <> 0 THEN
    RAISE EXCEPTION 'Income migration check failed: % income transactions (sum %), % items (sum %), % mismatches',
      income_count, income_sum, item_count, item_sum, month_errors;
  END IF;
  RAISE NOTICE 'Moved % income transactions (sum %) to one-time monthly items', income_count, income_sum;

  DELETE FROM "Transaction" WHERE "type" = 'INCOME';
END $$;

-- 3. Transactions are day-level expenses only ---------------------------------------------
ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_income_not_essential";
ALTER TABLE "Transaction" DROP COLUMN "type";
