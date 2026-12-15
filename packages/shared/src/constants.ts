export const DEFAULT_CURRENCY = 'AZN';
export const DEFAULT_TIMEZONE = 'Asia/Baku';

/** Max length of a transaction description ("Açıqlama"). */
export const DESCRIPTION_MAX_LENGTH = 500;

/** Upper bound for a single transaction: 1 000 000,00 ₼ (fits safely in a Postgres INT). */
export const MAX_AMOUNT_MINOR = 100_000_000;

/** Minor units per major unit (1 ₼ = 100 qəpik). */
export const MINOR_PER_MAJOR = 100;

/** Max categories (active + archived) per user. */
export const MAX_CATEGORIES = 50;

/** Transactions per page in GET /transactions. */
export const TRANSACTIONS_PAGE_SIZE = 30;

/** Bounds for GET /stats/trend?months=N. */
export const TREND_MONTHS_DEFAULT = 6;
export const TREND_MONTHS_MAX = 24;

/** Hour (local time) used for a backdated expense when no time was chosen: 00:00. */
export const BACKDATED_EXPENSE_HOUR = 0;

/** Max monthly items (income + fixed expenses) per user. */
export const MAX_MONTHLY_ITEMS = 100;
