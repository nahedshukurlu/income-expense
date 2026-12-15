import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Replays the real migration files in a scratch schema:
 *  1. the migrations from before income, then legacy expenses;
 *  2. the income/essential migrations → every expense survives as an EXPENSE and existing
 *     users get the new default categories; then income transactions (as they existed);
 *  3. the monthly-items migration → every income transaction becomes a one-time monthly
 *     item in its month (user's timezone) with the same amount, and transactions lose
 *     their type.
 */
const SCHEMA = 'migration_check';
const MIGRATIONS = fileURLToPath(new URL('../../prisma/migrations/', import.meta.url));
const INCOME_MIGRATIONS = [
  '20261211090000_rename_expense_to_transaction',
  '20261211090100_income_and_essential_expenses',
];
const MONTHLY_MIGRATION = '20261212090000_monthly_items';

const migrationSql = (name: string) => readFileSync(`${MIGRATIONS}${name}/migration.sql`, 'utf8');
const allMigrations = readdirSync(MIGRATIONS)
  .filter((d) => /^\d{14}_/.test(d))
  .sort();

let client: pg.Client;
const rows = async (sql: string) => (await client.query(sql)).rows;

beforeAll(async () => {
  client = new pg.Client({
    connectionString: process.env.TEST_DATABASE_URL,
    options: '-c TimeZone=UTC',
  });
  await client.connect();
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await client.query(`CREATE SCHEMA ${SCHEMA}`);
  await client.query(`SET search_path TO ${SCHEMA}`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await client.end();
});

describe('data migrations', () => {
  it('covers every migration file', () => {
    const before = allMigrations.filter((m) => m < INCOME_MIGRATIONS[0]!);
    expect(allMigrations).toEqual([...before, ...INCOME_MIGRATIONS, MONTHLY_MIGRATION]);
  });

  it('Expense → Transaction keeps every expense (as EXPENSE) and adds the new defaults', async () => {
    const before = allMigrations.filter((m) => m < INCOME_MIGRATIONS[0]!);
    expect(before.length).toBeGreaterThanOrEqual(2);
    for (const m of before) await client.query(migrationSql(m));

    // Legacy data, as it existed before income.
    await client.query(`
      INSERT INTO "User" ("id", "email", "passwordHash", "name", "updatedAt")
      VALUES ('u1', 'kohne@example.com', 'x', 'Köhnə', now());
      INSERT INTO "Category" ("id", "userId", "name", "avatar", "color", "sortOrder") VALUES
        ('c-food', 'u1', 'Ərzaq', '🛒', '#22C55E', 0),
        ('c-flat', 'u1', 'Mənzil', '🏠', '#8B5CF6', 1),
        ('c-gift', 'u1', 'Hədiyyə', '🎁', '#D946EF', 2);
      INSERT INTO "Expense" ("id", "userId", "categoryId", "amountMinor", "description", "spentAt", "updatedAt") VALUES
        ('e1', 'u1', 'c-food', 1250, 'Çörək', '2026-11-30T19:59:00Z', now()),
        ('e2', 'u1', 'c-flat', 65000, 'Kirayə', '2026-12-01T06:00:00Z', now()),
        ('e3', 'u1', 'c-gift', 3000, NULL, '2026-12-05T08:00:00Z', now());
    `);
    const legacy = await rows(
      `SELECT "id", "categoryId", "amountMinor", "description", "spentAt" FROM "Expense" ORDER BY "id"`,
    );

    for (const m of INCOME_MIGRATIONS) await client.query(migrationSql(m));

    expect((await rows(`SELECT to_regclass('${SCHEMA}."Expense"') AS t`))[0].t).toBeNull();
    const after = await rows(
      `SELECT "id", "categoryId", "amountMinor", "description", "spentAt", "type", "isEssential"
       FROM "Transaction" ORDER BY "id"`,
    );
    expect(after.map(({ type: _t, isEssential: _e, ...rest }) => rest)).toEqual(legacy);
    expect(after.every((r) => r.type === 'EXPENSE' && r.isEssential === null)).toBe(true);

    expect(
      await rows(
        `SELECT "name", "type", "isEssential", "sortOrder" FROM "Category" ORDER BY "type", "sortOrder"`,
      ),
    ).toEqual([
      { name: 'Ərzaq', type: 'EXPENSE', isEssential: false, sortOrder: 0 },
      { name: 'Mənzil', type: 'EXPENSE', isEssential: true, sortOrder: 1 },
      { name: 'Hədiyyə', type: 'EXPENSE', isEssential: false, sortOrder: 2 },
      { name: 'İpoteka və kredit', type: 'EXPENSE', isEssential: true, sortOrder: 3 },
      { name: 'Maaş', type: 'INCOME', isEssential: false, sortOrder: 0 },
      { name: 'Freelance', type: 'INCOME', isEssential: false, sortOrder: 1 },
      { name: 'Bonus', type: 'INCOME', isEssential: false, sortOrder: 2 },
      { name: 'Hədiyyə', type: 'INCOME', isEssential: false, sortOrder: 3 },
      { name: 'Faiz və investisiya', type: 'INCOME', isEssential: false, sortOrder: 4 },
      { name: 'Digər gəlir', type: 'INCOME', isEssential: false, sortOrder: 5 },
    ]);
  });

  it('income transactions become one-time monthly items; no income is lost', async () => {
    // Income as it was stored before monthly items (user u1 is in Asia/Baku, UTC+4).
    await client.query(`
      INSERT INTO "Transaction" ("id", "userId", "type", "categoryId", "amountMinor", "description", "spentAt", "updatedAt")
      SELECT v."id", 'u1', 'INCOME', c."id", v."amount", v."description", v."spentAt"::timestamptz, now()
      FROM (VALUES
        ('i1', 'Maaş',      340000, 'Dekabr maaşı',   '2026-12-01T06:00:00Z'),
        -- 30 Nov 21:00 UTC = 1 Dec 01:00 in Baku → December
        ('i2', 'Freelance',  45000, NULL,              '2026-11-30T21:00:00Z'),
        ('i3', 'Bonus',      80000, '   ',             '2026-10-20T12:00:00Z'),
        ('i4', 'Maaş',      330000, 'Noyabr maaşı',   '2026-11-01T06:00:00Z')
      ) AS v("id", "name", "amount", "description", "spentAt")
      JOIN "Category" c ON c."userId" = 'u1' AND c."type" = 'INCOME' AND c."name" = v."name";
    `);
    const incomeBefore = await rows(
      `SELECT COUNT(*)::int AS n, SUM("amountMinor")::int AS total FROM "Transaction" WHERE "type" = 'INCOME'`,
    );
    const expensesBefore = await rows(
      `SELECT "id", "categoryId", "amountMinor", "description", "spentAt", "isEssential"
       FROM "Transaction" WHERE "type" = 'EXPENSE' ORDER BY "id"`,
    );

    await client.query(migrationSql(MONTHLY_MIGRATION));

    const items = await rows(`
      SELECT i."id", i."type", c."name" AS category, i."title", i."isEssential",
             i."startMonth", i."endMonth", a."effectiveFrom", a."amountMinor"
      FROM "MonthlyItem" i
      JOIN "Category" c ON c."id" = i."categoryId"
      JOIN "MonthlyItemAmount" a ON a."monthlyItemId" = i."id"
      ORDER BY i."id"`);
    const one = (month: string) => ({ startMonth: month, endMonth: month, effectiveFrom: month });
    expect(items).toEqual([
      {
        id: 'mi1',
        type: 'INCOME',
        category: 'Maaş',
        title: 'Dekabr maaşı',
        isEssential: false,
        ...one('2026-12'),
        amountMinor: 340000,
      },
      {
        id: 'mi2',
        type: 'INCOME',
        category: 'Freelance',
        title: 'Freelance',
        isEssential: false,
        ...one('2026-12'),
        amountMinor: 45000,
      },
      {
        id: 'mi3',
        type: 'INCOME',
        category: 'Bonus',
        title: 'Bonus',
        isEssential: false,
        ...one('2026-10'),
        amountMinor: 80000,
      },
      {
        id: 'mi4',
        type: 'INCOME',
        category: 'Maaş',
        title: 'Noyabr maaşı',
        isEssential: false,
        ...one('2026-11'),
        amountMinor: 330000,
      },
    ]);
    expect({
      n: items.length,
      total: items.reduce((s, i) => s + i.amountMinor, 0),
    }).toEqual(incomeBefore[0]);

    // Transactions are expenses only now: no income rows and no "type" column.
    const columns = await rows(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = '${SCHEMA}' AND table_name = 'Transaction'`,
    );
    expect(columns.map((c) => c.column_name)).not.toContain('type');
    expect(
      await rows(
        `SELECT "id", "categoryId", "amountMinor", "description", "spentAt", "isEssential"
         FROM "Transaction" ORDER BY "id"`,
      ),
    ).toEqual(expensesBefore);
  });

  it('deleting a user cascades to categories, transactions and monthly items', async () => {
    await client.query(`
      INSERT INTO "MonthlyItemOverride" ("id", "monthlyItemId", "month", "isSkipped")
      VALUES ('o1', 'mi1', '2026-12', true)`);
    await client.query(`DELETE FROM "User" WHERE "id" = 'u1'`);
    for (const table of [
      'Transaction',
      'Category',
      'MonthlyItem',
      'MonthlyItemAmount',
      'MonthlyItemOverride',
    ]) {
      expect((await rows(`SELECT count(*)::int AS n FROM "${table}"`))[0].n).toBe(0);
    }
  });
});
