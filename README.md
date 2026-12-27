# Xərclər — Personal Expense Tracker

A mobile-first, installable web app (PWA) for logging income and expenses with a
description and a category avatar, browsing them month by month, and seeing how much is
saved and where the money goes. UI in **Azerbaijani** (default), **English** and **Russian**; amounts in **AZN (₼)**.

- **Home** — month switcher; summary **Gəlir / Xərc / Qənaət** (red **Kəsir** when
  negative; Xərc split into **Sabit / Gündəlik**), savings rate, net change vs last month,
  the **Əsas / Digər xərclər** split and **Əsas xərclərdən sonra qalan**. Above the daily
  list, **Aylıq gəlir və sabit xərclər**: the month-based items of the month (“Hər ay”
  badge, overridden/skipped markers); tapping one opens actions: change the amount for
  this month only / from this month on / for all months, skip or restore the month, stop
  from this month, delete. A prompt appears when the month has no income. Day-level
  expenses are grouped by day (infinite scroll) or shown as charts (income vs expense,
  donut → tap to filter, daily bars, category ranking); filter **Hamısı / Əsas / Digər**
  narrows every expense figure and chart. Floating **+** opens the sheet for an expense;
  long-press it or tap the small green button for income.
- **Add sheet** — **Xərc / Gəlir**. Income is always month-based: amount, category,
  title, month (month + year picker, defaults to the month being viewed), “Hər ay
  təkrarlansın” (on by default) and an optional “Bitmə ayı”. Expenses keep the day-level
  form (date, description, “Əsas xərc kimi qeyd et”), or with **Aylıq sabit xərc
  (tarixsiz)** become a month-based fixed expense (essential by default).
- **Aylıq** — all income and fixed expenses (active first, ended ones under “Bitmiş”),
  totals (recurring income, fixed expenses, what is left after them) and a detail view
  per item (`/monthly?id=…`): amount history, month exceptions, edit, stop, delete.
- **Arxiv** — every month from the first data to the current month with income, expense
  (fixed + daily) and a coloured net badge.
- **Trendlər** — 6 months of income vs expense bars with a net line and the total saved;
  stacked expenses by category with direction; essential expenses (incl. fixed items) by
  category.
- **Ayarlar** — profile, timezone, theme, **Kateqoriyalar** (expense/income tabs, “Əsas
  xərc”, avatars, colors, reorder, archive), two CSV exports (day-level expenses; monthly
  items with amount history), logout and a **Təhlükəli zona**: permanent account deletion
  (password required, CSV download offered first).

## Requirements

| Tool       | Version                                                          |
| ---------- | ---------------------------------------------------------------- |
| Node.js    | ≥ 22.12 (`.nvmrc` → 22 LTS; newer versions work)                 |
| pnpm       | 12 (pinned in `package.json` → `packageManager`)                 |
| PostgreSQL | 17 (Homebrew by default; `docker-compose.yml` as an alternative) |

Enable pnpm via Corepack:

```bash
corepack enable pnpm
# Node ≥ 25 no longer ships Corepack. Install it first, or install pnpm directly:
#   npm i -g corepack && corepack enable pnpm      # or: npm i -g pnpm
```

## Local setup

### 1. PostgreSQL (Homebrew)

```bash
# Homebrew itself, if missing: https://brew.sh
brew install postgresql@17
brew services start postgresql@17
# Put psql on PATH if needed (Apple Silicon):
echo 'export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

Alternative: `docker compose up -d` starts Postgres 17 with the same role, password,
port and both databases — nothing else changes.

### 2. Install, configure, migrate, seed

```bash
pnpm install                                   # also generates the Prisma client
cp apps/api/.env.example apps/api/.env         # set JWT_ACCESS_SECRET (openssl rand -base64 48)
cp apps/web/.env.example apps/web/.env.local
pnpm db:setup                                  # creates role "expense" + databases expense, expense_test
pnpm db:deploy                                 # applies migrations
pnpm db:seed                                   # demo data (refuses to run with NODE_ENV=production)
```

The seed prints the demo login: **demo@example.com / Demo12345!** — about 3½ months of
realistic data: month-based income (salary with a raise, interest with a one-month
override, one-time freelance jobs, a bonus and a gift), fixed monthly expenses (mortgage,
MTK with one skipped month, internet) and day-level expenses (utilities, a monthly
medicine marked essential, groceries, …), including one at 23:59 on the last day of a month and one at 00:01
on the 1st (to see month grouping in Baku time).

### 3. Run

```bash
pnpm dev
```

- Web: <http://localhost:3000> (open this one)
- API: <http://localhost:4000> — but the browser never calls it directly: Next.js
  rewrites `/api/v1/*` to it, so `curl http://localhost:3000/api/v1/health` → `{"status":"ok"}`.

The service worker is disabled in `pnpm dev`. To try the PWA (install, offline shell):
`pnpm build && pnpm --filter @expense/web start` (with the API running).

## Tests

```bash
pnpm test                                # everything (needs Postgres for the API integration tests)
pnpm --filter @expense/shared test       # money, month boundaries, date/time rule, stats math
pnpm --filter @expense/web test          # single-flight refresh, Azerbaijani date labels
pnpm --filter @expense/api test:unit     # JWT, cursor, CSV escaping
pnpm --filter @expense/api test:integration   # real Postgres (expense_test), no mocks
```

Integration tests migrate and truncate `TEST_DATABASE_URL` (the name must end in
`_test`, otherwise they refuse to run). They cover register/login, refresh rotation,
the 20-second grace period, reuse detection, sliding 30-day and absolute 90-day
sessions, rate limiting by `X-Forwarded-For`, day-level expense CRUD (expense
categories only), the date/time rule (optional time, 00:00 default, no future time), Baku month boundaries, timezone changes, pagination, CSV
exports, categories, monthly items (one-time/recurring, amount scopes, skip/restore,
stop, delete, validation, access control between users), stats with monthly items
(income, fixed + daily expenses, essential split and filter, daily average from daily
expenses only, no future months, month range), account deletion (wrong password,
everything incl. monthly items removed, tokens revoked, one user can't delete another),
and replays of the data migrations (Expense → Transaction; income transactions → one-time
monthly items with the right month and amount, no `type` left on transactions).

Other checks: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`.

## Scripts

| Command                            | What it does                                                    |
| ---------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                         | API (tsx watch, :4000) + web (Next.js, :3000)                   |
| `pnpm build`                       | Production builds (API bundle with tsup, Next.js build)         |
| `pnpm test`                        | Vitest in every package                                         |
| `pnpm lint`                        | ESLint                                                          |
| `pnpm typecheck`                   | TypeScript (strict)                                             |
| `pnpm format`                      | Prettier                                                        |
| `pnpm db:setup`                    | Create local role + databases (needs `psql`)                    |
| `pnpm db:migrate`                  | Create a new migration after editing `schema.prisma` (dev only) |
| `pnpm db:deploy`                   | Apply pending migrations                                        |
| `pnpm db:seed`                     | Re-create the demo user and data                                |
| `pnpm db:studio`                   | Prisma Studio                                                   |
| `pnpm --filter @expense/web icons` | Regenerate the PWA icons                                        |

## Project structure

```
apps/
  api/                    Fastify + Prisma (PostgreSQL), REST under /api/v1
    prisma/               schema.prisma, migrations/, seed.ts
    src/
      app.ts              plugins, error format, CORS, rate limit, route registration
      lib/                JWT (HS256), refresh tokens, cookies, argon2, errors (Azerbaijani)
      modules/            auth · categories · transactions (cursor, CSV) · monthly-items · stats
      generated/prisma/   generated Prisma client (git-ignored)
    test/                 integration tests against the _test database
  web/                    Next.js App Router
    src/app/              routes: (auth)/login, (auth)/register, (app)/…, ~offline, sw.ts, manifest.ts
    src/components/       screens (home, archive, trends, categories, settings), shell, ui (shadcn)
    src/lib/              api client, TanStack Query hooks, optimistic cache helpers, dates
    src/lib/i18n/az.ts    ← every UI string, in one file
packages/
  shared/                 Zod schemas + types, money and month/timezone helpers, stats math
docker-compose.yml        optional Postgres for later use
scripts/setup-local-db.sh creates the local role and databases
```

## How it works (key decisions)

- **Money** is integer qəpik (`amountMinor`) end to end. Display uses
  `Intl.NumberFormat("az-AZ")` with a non-breaking space as the thousands separator
  (`1 234,50 ₼`) — ICU's default for az-AZ is `1.234,50 ₼`. No floating point anywhere.
- **Months and days** are computed in the user's timezone. Timestamps are `timestamptz`;
  stats group in PostgreSQL with `"spentAt" AT TIME ZONE <user tz>`. Changing the
  timezone regroups all existing data.
- **Date and time of an expense**: the form sends a date and, for an earlier day, an
  optional time (`HH:mm`, user's timezone). The server stores the chosen time; without
  one, _now_ for today and 00:00 for an earlier day. A time later than now is rejected
  (`FUTURE_DATE`). Editing keeps the stored time unless the day or time is changed.
  (Before this rule, backdated expenses were stored at 12:00; those stay as they are.)
- **Data isolation**: every query filters by `userId`; additionally a composite FK
  `(categoryId, userId) → Category(id, userId)` makes cross-user links impossible in the DB.
- **Auth**: 15-min access JWT + opaque refresh token, both httpOnly `SameSite=Lax`
  cookies (`Secure` only in production). Refresh tokens are stored as SHA-256 hashes,
  grouped in a family per login: sliding 30 days, capped at 90 days after the first login.
  Rotation on every refresh; a just-rotated token is accepted once within 20 s (parallel
  requests); reuse after 20 s revokes all of the user's sessions. The web client refreshes
  single-flight: one refresh request, other failed requests wait and retry.
- **Password reset**: `/forgot-password` emails a link through Brevo's HTTP API (one per user in
  5 minutes; the answer never tells whether the account exists). The link is signed with the
  current password hash instead of being stored, so it works once and for one hour; using it
  ends all of the user's sessions. Links point to the first `WEB_ORIGIN`. The admin password
  isn't covered: it lives in the environment.
- **Transactions** are day-level expenses only (expense categories, a date and optional
  time, see above). Categories keep `type EXPENSE | INCOME`.
- **Monthly items** (`MonthlyItem`, `MonthlyItemAmount`, `MonthlyItemOverride`): income
  and fixed expenses without a date, covering whole months `startMonth`…`endMonth` (null
  = no end; one-time = same month). The amount for month M is the version with the latest
  `effectiveFrom ≤ M`; an override replaces one month's amount or skips it. Months are
  plain `YYYY-MM` strings (no timezone logic) and are resolved in code
  (`packages/shared/src/monthly.ts`); day-level expenses stay aggregated in SQL. Stats
  never contain months after the current one. Changes to monthly items refetch instead of
  patching caches optimistically.
- **Migrations**: `20261211090000_rename_expense_to_transaction` (rename only, data
  kept), `20261211090100_income_and_essential_expenses` (types, essential flags, default
  categories) and `20261212090000_monthly_items` (new tables; every INCOME transaction
  becomes a one-time monthly item in its month in the user's timezone — counts, sums and
  months are verified inside the migration before the income rows are removed — then
  `Transaction.type` is dropped).
- **Savings**: income = INCOME monthly items; expense = day-level expenses + EXPENSE
  monthly items; `net = income − expense`; `savingsRate = net ÷ income × 100` (null when
  there is no income). The daily average uses day-level expenses only.
- **Essential expenses**: `Category.isEssential` plus a nullable `Transaction.isEssential`
  override; the effective value is `COALESCE(tx, category)` in SQL. Fixed monthly items
  carry their own flag. The form stores an
  override only when it differs from the category. `?essential=true|false` on
  `/transactions` and `/stats/*` narrows the expense figures; income, net, savings rate and
  the essential/other split always use all transactions.
- **Account deletion**: `DELETE /api/v1/auth/me {password}` (strict rate limit) verifies
  the password with argon2, revokes refresh tokens and deletes the user in one DB
  transaction (categories, transactions and monthly items with their history cascade), clears cookies, returns 204. A wrong
  password is `400 INVALID_PASSWORD` (not 401, so the client doesn't try to refresh).
- **Optimistic UI**: create/edit/delete update the list, summary, charts and archive
  caches immediately and roll back on error. Deletes wait out the 5-second undo window
  before calling the API (flushed with `keepalive` if the page closes).
- **Languages**: `apps/web/src/lib/i18n/` — `az.ts` (default), `en.ts`, `ru.ts` with the
  same shape (`Messages`; a test fails on a missing key). Components use `useT()`; plain
  helpers and callbacks use `getT()`. The choice (Ayarlar → Dil, or AZ/EN/RU on the login
  page) is stored in `localStorage` on the device; the server renders Azerbaijani and the
  saved language applies right after load, remounting the UI. Dates use the matching
  date-fns / react-day-picker locale. API error messages are Azerbaijani; in English and
  Russian the client shows its own message for the error code. CSV exports and the default
  category names created at registration stay Azerbaijani.
- **PWA**: Serwist (Turbopack integration) precaches the app shell and all screens;
  `/api/*` and `/ingest-xr/*` are never cached by the service worker. An offline banner explains that
  changes are sent when the connection returns.
- **Analytics** (optional): PostHog EU through the first-party `/ingest-xr/*` rewrites.
  Users are identified by id only; the custom events (`apps/web/src/lib/analytics.ts`)
  carry no amounts, descriptions or category names, and autocapture is off because it
  would send the text of clicked elements.
- **Admin page** (`/admin`, optional): lists registered users (name, email, registration and
  last sign-in, number of records) and, per user, activity: last activity, active sessions,
  records added per month. Never amounts, descriptions or category names. A user's account can
  be deleted permanently (confirmed by typing their email). Sign-in is
  `ADMIN_EMAIL` plus a password of which the API only knows the argon2id hash; without both
  there are no admin routes. The one-hour session is separate from user sessions. To make a
  hash, run in `apps/api`:
  `node -e "require('argon2').hash(process.argv[1]).then(console.log)" 'your-secret'`.

## Environment variables

**API** (`apps/api/.env`)

| Variable              | Example / default                                          | Notes                                                       |
| --------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| `DATABASE_URL`        | `postgresql://expense:expense@localhost:5432/expense`      | required                                                    |
| `TEST_DATABASE_URL`   | `postgresql://expense:expense@localhost:5432/expense_test` | tests only; name must end in `_test`                        |
| `JWT_ACCESS_SECRET`   | 48 random bytes, base64                                    | required, ≥ 32 chars                                        |
| `WEB_ORIGIN`          | `http://localhost:3000`                                    | CORS allow-list (comma-separated)                           |
| `TRUST_PROXY`         | `true`                                                     | `true`, `false`, a hop count, or IPs/CIDRs (see Deployment) |
| `PORT` / `HOST`       | `4000` / `0.0.0.0`                                         |                                                             |
| `NODE_ENV`            | `development`                                              | `production` turns on `Secure` cookies                      |
| `ADMIN_EMAIL`         | `admin@example.com`                                        | optional; admin page email                                  |
| `ADMIN_PASSWORD_HASH` | `'$argon2id$…'`                                            | optional; admin page password (hash)                        |
| `BREVO_API_KEY`       | `xkeysib-…`                                                | optional; sends password reset emails                       |
| `MAIL_FROM`           | `you@example.com`                                          | optional; sender verified in Brevo                          |

**Web** (`apps/web/.env.local`)

| Variable                            | Example                 | Notes                                                              |
| ----------------------------------- | ----------------------- | ------------------------------------------------------------------ |
| `API_ORIGIN`                        | `http://localhost:4000` | server-side only; target of the `/api/v1/*` rewrite (build time)   |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | `phc_…`                 | optional; PostHog project token (build time). Empty = no analytics |

## Deployment

The browser only ever talks to the web origin. Vercel proxies `/api/v1/*` to the API,
so cookies are first-party, `SameSite=Lax` works, and CORS stays strict.

```
Browser ──► Vercel (Next.js)  ──rewrite /api/v1/*──►  Railway / Render (Fastify)  ──►  Neon (Postgres)
```

### 1. Database — Neon

1. Create a project (region close to your API, e.g. Frankfurt).
2. Copy the **pooled** connection string (`…-pooler…/neondb?sslmode=require`) for the API.
3. Migrations: `DATABASE_URL="<neon url>" pnpm db:deploy` (or as the API's pre-deploy step below).
   Don't run the seed in production — it refuses when `NODE_ENV=production`.

### 2. API — Railway (or Render)

**Railway**: New service from the repo, root = repository root.

- Build: `corepack enable pnpm && pnpm install --frozen-lockfile && pnpm --filter @expense/api build`
- Pre-deploy: `pnpm --filter @expense/api db:deploy`
- Start: `pnpm --filter @expense/api start`
- Variables:
  - `NODE_ENV=production`
  - `DATABASE_URL=<neon pooled url>`
  - `JWT_ACCESS_SECRET=<openssl rand -base64 48>`
  - `WEB_ORIGIN=https://<your-app>.vercel.app` (add your custom domain too, comma-separated)
  - `TRUST_PROXY=2` — requests pass Vercel's proxy and Railway's edge; trusting exactly
    those 2 hops makes `request.ip` (used for rate limiting) the real client IP and
    prevents spoofing via a hand-made `X-Forwarded-For`. `true` also works but trusts any hop.
  - `PORT` is provided by Railway; `HOST=0.0.0.0`.

**Render**: Web Service, same build/start commands, add the pre-deploy command, same
variables (Render's proxy also counts as one hop).

Check: `curl https://<api-host>/api/v1/health` → `{"status":"ok"}`.

### 3. Web — Vercel

1. Import the repo, **Root Directory = `apps/web`**, framework Next.js. Vercel detects
   pnpm and installs the whole workspace.
2. Environment variable: `API_ORIGIN=https://<api-host>` (no trailing slash).
   Optional: `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` turns on analytics.
   `API_ORIGIN` is read by `next.config.ts` at build time:

   ```ts
   async rewrites() {
     return [
       { source: '/api/v1/:path*', destination: `${API_ORIGIN}/api/v1/:path*` },
       // …PostHog proxy
     ];
   }
   ```

   Redeploy after changing it.

3. Deploy, then open the site, register and add an expense and an income. The app is installable from
   the browser menu ("Add to Home Screen" / "Install app").

## Known limitations

- No email features (password reset, verification) — out of scope by design.
- Only AZN is offered; the `currency` column is kept for the future.
- Offline: screens and already-loaded data stay usable; new changes are queued in
  memory and sent when the connection returns (they are lost if the app is closed while offline).
- CSV uses comma separators and a dot as decimal mark (machine-friendly); Excel with
  Azerbaijani regional settings may need "Data → From Text/CSV".
