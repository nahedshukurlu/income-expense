/**
 * Development seed: (re)creates a demo user with default categories and ~3 months
 * of realistic expenses and income (salary, freelance, bonus, interest), so lists,
 * savings and charts have something to show.
 *
 *   pnpm db:seed
 *
 * Refuses to run when NODE_ENV=production.
 */
import 'dotenv/config';
import { TZDate } from '@date-fns/tz';
import {
  DEFAULT_TIMEZONE,
  currentMonthKey,
  daysInMonth,
  parseMonthKey,
  shiftMonth,
} from '@expense/shared';
import { createDb } from '../src/db.ts';
import type { Prisma, TransactionType } from '../src/generated/prisma/client.ts';
import { hashPassword } from '../src/lib/password.ts';
import { defaultCategoryRows } from '../src/modules/categories/defaults.ts';

if (process.env.NODE_ENV === 'production') {
  console.error(
    '✖ Refusing to seed: NODE_ENV is "production". The seed script is for development only.',
  );
  process.exit(1);
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('✖ DATABASE_URL is not set (copy apps/api/.env.example to apps/api/.env).');
  process.exit(1);
}

const DEMO_EMAIL = 'demo@example.com';
const DEMO_PASSWORD = 'Demo12345!';
const TZ = DEFAULT_TIMEZONE;
const MONTHS_BACK = 3;

// Deterministic PRNG (mulberry32) so every seed run produces the same data.
function createRandom(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    chance: (p: number) => next() < p,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
    /** Random amount in minor units between min and max AZN, rounded to 10 qəpik. */
    amount: (minAzn: number, maxAzn: number) =>
      Math.max(10, Math.round((minAzn + next() * (maxAzn - minAzn)) * 10) * 10),
  };
}

interface DailyRule {
  category: string;
  probability: number;
  min: number;
  max: number;
  descriptions: readonly string[];
  hours: [number, number];
}

const DAILY_RULES: readonly DailyRule[] = [
  {
    category: 'Ərzaq',
    probability: 0.65,
    min: 4,
    max: 55,
    hours: [9, 21],
    descriptions: [
      'Market',
      'Çörək və süd',
      'Meyvə-tərəvəz',
      'Həftəlik alış-veriş',
      'Ət',
      'Su və içkilər',
      '',
    ],
  },
  {
    category: 'Kafe və restoran',
    probability: 0.35,
    min: 5,
    max: 45,
    hours: [12, 22],
    descriptions: ['Nahar', 'Qəhvə', 'Dostlarla şam yeməyi', 'Çay evi', 'Şirniyyat', ''],
  },
  {
    category: 'Nəqliyyat',
    probability: 0.6,
    min: 1,
    max: 14,
    hours: [8, 20],
    descriptions: ['Taksi', 'Metro kartı', 'Avtobus', 'Taksi — işə', 'Benzin', ''],
  },
  {
    category: 'Sağlamlıq',
    probability: 0.05,
    min: 8,
    max: 80,
    hours: [10, 19],
    descriptions: ['Aptek', 'Vitaminlər', 'Həkim qəbulu', 'Diş həkimi'],
  },
  {
    category: 'Geyim',
    probability: 0.04,
    min: 25,
    max: 180,
    hours: [12, 20],
    descriptions: ['Ayaqqabı', 'Köynək', 'Qış gödəkçəsi', 'İdman geyimi'],
  },
  {
    category: 'Əyləncə',
    probability: 0.08,
    min: 8,
    max: 50,
    hours: [17, 23],
    descriptions: ['Kino', 'Konsert bileti', 'Boulinq', 'Kitab mağazası'],
  },
  {
    category: 'Hədiyyə',
    probability: 0.03,
    min: 20,
    max: 150,
    hours: [11, 20],
    descriptions: ['Ad günü hədiyyəsi', 'Gül', 'Toy hədiyyəsi'],
  },
  {
    category: 'Təhsil',
    probability: 0.03,
    min: 15,
    max: 120,
    hours: [10, 20],
    descriptions: ['Onlayn kurs', 'Kitab', 'İngilis dili dərsi'],
  },
  {
    category: 'Digər',
    probability: 0.05,
    min: 3,
    max: 40,
    hours: [10, 20],
    descriptions: ['Təmir xırdavatı', 'Poçt', 'Telefon aksesuarı', ''],
  },
];

interface MonthlyRule {
  category: string;
  day: number;
  hour: number;
  minAzn: number;
  maxAzn: number;
  description: string;
}

/** Day-level bills that vary from month to month (fixed ones are monthly items below). */
const MONTHLY_RULES: readonly MonthlyRule[] = [
  { category: 'Kommunal', day: 5, hour: 18, minAzn: 18, maxAzn: 45, description: 'İşıq pulu' },
  { category: 'Kommunal', day: 5, hour: 18, minAzn: 15, maxAzn: 60, description: 'Qaz pulu' },
  { category: 'Kommunal', day: 6, hour: 18, minAzn: 5, maxAzn: 12, description: 'Su pulu' },
  { category: 'Abunəliklər', day: 2, hour: 9, minAzn: 15, maxAzn: 15, description: 'Mobil tarif' },
  {
    category: 'Abunəliklər',
    day: 12,
    hour: 9,
    minAzn: 6.99,
    maxAzn: 6.99,
    description: 'Musiqi abunəliyi',
  },
  {
    category: 'Abunəliklər',
    day: 20,
    hour: 9,
    minAzn: 9.99,
    maxAzn: 9.99,
    description: 'Film platforması',
  },
];

const FREELANCE_JOBS = ['Veb-sayt sifarişi', 'Loqo dizaynı', 'Tərcümə işi', 'Konsultasiya'];

function localInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  return new Date(new TZDate(year, month - 1, day, hour, minute, 0, 0, TZ).getTime());
}

async function main() {
  const db = createDb(DATABASE_URL as string);
  const random = createRandom(20261210);
  const now = new Date();

  try {
    // Idempotent: wipe the previous demo user (cascades to categories, transactions, tokens).
    await db.user.deleteMany({ where: { email: DEMO_EMAIL } });

    const user = await db.user.create({
      data: {
        email: DEMO_EMAIL,
        name: 'Demo İstifadəçi',
        passwordHash: await hashPassword(DEMO_PASSWORD),
      },
    });
    await db.category.createMany({ data: defaultCategoryRows(user.id) });
    const categories = await db.category.findMany({ where: { userId: user.id } });
    // "Hədiyyə" exists as an expense and as an income category → key by type too.
    const categoryId = new Map(categories.map((c) => [`${c.type}:${c.name}`, c.id]));
    const idOf = (name: string, type: TransactionType): string => {
      const id = categoryId.get(`${type}:${name}`);
      if (!id) throw new Error(`Unknown seed category: ${type} ${name}`);
      return id;
    };

    const transactions: Prisma.TransactionCreateManyInput[] = [];
    const push = (
      category: string,
      spentAt: Date,
      amountMinor: number,
      description: string,
      isEssential: boolean | null = null,
    ) => {
      if (spentAt > now) return; // never create future transactions
      transactions.push({
        userId: user.id,
        categoryId: idOf(category, 'EXPENSE'),
        amountMinor,
        description: description || null,
        isEssential,
        spentAt,
      });
    };
    const add = (category: string, spentAt: Date, amountMinor: number, description: string) =>
      push(category, spentAt, amountMinor, description);

    const thisMonth = currentMonthKey(TZ, now);
    const firstMonth = shiftMonth(thisMonth, -MONTHS_BACK);
    const month = (offset: number) => shiftMonth(thisMonth, offset);

    // Month-based income and fixed expenses ("Aylıq"): set once, no dates.
    let monthlyItemCount = 0;
    const addItem = async (item: {
      type: TransactionType;
      category: string;
      title: string;
      start: string;
      end?: string | null;
      isEssential?: boolean;
      amounts: [string, number][];
      overrides?: { month: string; amountMinor?: number; isSkipped?: boolean }[];
    }) => {
      monthlyItemCount++;
      await db.monthlyItem.create({
        data: {
          userId: user.id,
          type: item.type,
          categoryId: idOf(item.category, item.type),
          title: item.title,
          isEssential: item.isEssential ?? false,
          startMonth: item.start,
          endMonth: item.end === undefined ? null : item.end,
          amounts: {
            create: item.amounts.map(([effectiveFrom, amountMinor]) => ({
              effectiveFrom,
              amountMinor,
            })),
          },
          overrides: { create: item.overrides ?? [] },
        },
      });
    };
    // Salary with a raise last month (earlier months keep the old amount).
    await addItem({
      type: 'INCOME',
      category: 'Maaş',
      title: 'Maaş',
      start: firstMonth,
      amounts: [
        [firstMonth, 340000],
        [month(-1), 360000],
      ],
    });
    await addItem({
      type: 'INCOME',
      category: 'Faiz və investisiya',
      title: 'Depozit faizi',
      start: firstMonth,
      amounts: [[firstMonth, 2500]],
      overrides: [{ month: thisMonth, amountMinor: 3100 }],
    });
    await addItem({
      type: 'INCOME',
      category: 'Bonus',
      title: 'Rüblük bonus',
      start: month(-2),
      end: month(-2),
      amounts: [[month(-2), 80000]],
    });
    await addItem({
      type: 'INCOME',
      category: 'Hədiyyə',
      title: 'Ad günü hədiyyəsi',
      start: month(-1),
      end: month(-1),
      amounts: [[month(-1), 10000]],
    });
    // 0–2 one-time freelance jobs a month.
    for (let offset = -MONTHS_BACK; offset <= 0; offset++) {
      for (let job = random.int(0, 2); job > 0; job--) {
        await addItem({
          type: 'INCOME',
          category: 'Freelance',
          title: random.pick(FREELANCE_JOBS),
          start: month(offset),
          end: month(offset),
          amounts: [[month(offset), random.amount(150, 600)]],
        });
      }
    }
    // Fixed monthly expenses.
    await addItem({
      type: 'EXPENSE',
      category: 'İpoteka və kredit',
      title: 'İpoteka',
      // Starts with the demo data so the archive isn't padded with mortgage-only months.
      start: firstMonth,
      end: '2035-02',
      isEssential: true,
      amounts: [[firstMonth, 115000]],
    });
    await addItem({
      type: 'EXPENSE',
      category: 'Mənzil',
      title: 'MTK xidmət haqqı',
      start: firstMonth,
      isEssential: true,
      amounts: [[firstMonth, 2500]],
      overrides: [{ month: month(-2), isSkipped: true }],
    });
    await addItem({
      type: 'EXPENSE',
      category: 'Kommunal',
      title: 'İnternet',
      start: firstMonth,
      isEssential: true,
      amounts: [[firstMonth, 3000]],
    });
    for (let offset = MONTHS_BACK; offset >= 0; offset--) {
      const key = shiftMonth(thisMonth, -offset);
      const { year, month } = parseMonthKey(key);

      for (const rule of MONTHLY_RULES) {
        const minute = random.int(0, 59);
        add(
          rule.category,
          localInstant(year, month, rule.day, rule.hour, minute),
          random.amount(rule.minAzn, rule.maxAzn),
          rule.description,
        );
      }

      // Monthly medicine: not an essential category, but marked essential per transaction.
      push(
        'Sağlamlıq',
        localInstant(year, month, 15, 18, random.int(0, 59)),
        4000,
        'Dərman (aylıq)',
        true,
      );

      for (let day = 1; day <= daysInMonth(key); day++) {
        for (const rule of DAILY_RULES) {
          if (!random.chance(rule.probability)) continue;
          const at = localInstant(
            year,
            month,
            day,
            random.int(rule.hours[0], rule.hours[1]),
            random.int(0, 59),
          );
          add(rule.category, at, random.amount(rule.min, rule.max), random.pick(rule.descriptions));
        }
      }
    }

    // Month-boundary examples in Baku time, handy for checking month grouping by eye.
    const prev = parseMonthKey(shiftMonth(thisMonth, -1));
    const cur = parseMonthKey(thisMonth);
    add(
      'Ərzaq',
      localInstant(prev.year, prev.month, daysInMonth(shiftMonth(thisMonth, -1)), 23, 59),
      1250,
      'Gecə marketi (23:59)',
    );
    add(
      'Kafe və restoran',
      localInstant(cur.year, cur.month, 1, 0, 1),
      850,
      'Gecə yarısı qəlyanaltı (00:01)',
    );

    await db.transaction.createMany({ data: transactions });

    console.log(`✔ Seeded demo user ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
    console.log(
      `  ${categories.length} categories, ${transactions.length} day-level expenses and ` +
        `${monthlyItemCount} monthly items (income + fixed expenses) over ${MONTHS_BACK + 1} months`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
