import type { TransactionType } from './schemas/transaction';

export interface DefaultCategory {
  type: TransactionType;
  name: string;
  avatar: string;
  color: string;
  /** "Əsas xərc": large fixed monthly costs (expense categories only). */
  isEssential: boolean;
}

/** Palette offered in the category editor. Every default category uses one of these. */
export const CATEGORY_COLORS = [
  '#22C55E', // green
  '#16A34A', // dark green
  '#14B8A6', // teal
  '#06B6D4', // cyan
  '#0EA5E9', // sky
  '#3B82F6', // blue
  '#6366F1', // indigo
  '#8B5CF6', // violet
  '#D946EF', // fuchsia
  '#EC4899', // pink
  '#EF4444', // red
  '#F97316', // orange
  '#F59E0B', // amber
  '#EAB308', // yellow
  '#84CC16', // lime
  '#A16207', // brown
  '#64748B', // slate
  '#78716C', // stone
] as const;

const expense = (name: string, avatar: string, color: string, isEssential = false) =>
  ({ type: 'EXPENSE', name, avatar, color, isEssential }) as const satisfies DefaultCategory;
const income = (name: string, avatar: string, color: string) =>
  ({ type: 'INCOME', name, avatar, color, isEssential: false }) as const satisfies DefaultCategory;

/** Expense categories seeded for every new user on signup (order = sortOrder). */
export const DEFAULT_EXPENSE_CATEGORIES: readonly DefaultCategory[] = [
  expense('Ərzaq', '🛒', '#22C55E'),
  expense('Kafe və restoran', '🍽️', '#F97316'),
  expense('Nəqliyyat', '🚕', '#EAB308'),
  expense('Kommunal', '💡', '#06B6D4', true),
  expense('Mənzil', '🏠', '#8B5CF6', true),
  expense('İpoteka və kredit', '🏦', '#A16207', true),
  expense('Sağlamlıq', '💊', '#EF4444'),
  expense('Geyim', '👕', '#EC4899'),
  expense('Əyləncə', '🎬', '#6366F1'),
  expense('Təhsil', '📚', '#0EA5E9'),
  expense('Hədiyyə', '🎁', '#D946EF'),
  expense('Abunəliklər', '📱', '#14B8A6'),
  expense('Digər', '📦', '#64748B'),
];

/** Income categories seeded for every new user on signup (order = sortOrder). */
export const DEFAULT_INCOME_CATEGORIES: readonly DefaultCategory[] = [
  income('Maaş', '💼', '#16A34A'),
  income('Freelance', '💻', '#3B82F6'),
  income('Bonus', '🎉', '#F59E0B'),
  income('Hədiyyə', '🎁', '#EC4899'),
  income('Faiz və investisiya', '📈', '#14B8A6'),
  income('Digər gəlir', '💰', '#84CC16'),
];

export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  ...DEFAULT_EXPENSE_CATEGORIES,
  ...DEFAULT_INCOME_CATEGORIES,
];

/** Curated avatar set for the category emoji picker (~60). */
export const AVATAR_EMOJIS = [
  // Food & drink
  '🛒',
  '🍽️',
  '☕',
  '🍔',
  '🍕',
  '🥗',
  '🍞',
  '🥩',
  '🍎',
  '🍰',
  '🍺',
  '🧃',
  // Transport & travel
  '🚕',
  '🚌',
  '🚇',
  '🚗',
  '⛽',
  '🅿️',
  '✈️',
  '🚆',
  '🛴',
  '🧳',
  '🏨',
  '🗺️',
  // Home & utilities
  '🏠',
  '💡',
  '🔥',
  '💧',
  '📶',
  '🛋️',
  '🧹',
  '🔧',
  '🪴',
  '🧺',
  // Health & personal
  '💊',
  '🏥',
  '🦷',
  '💪',
  '💇',
  '🧴',
  '👓',
  // Shopping & clothes
  '👕',
  '👗',
  '👟',
  '👜',
  '💍',
  '🛍️',
  // Fun, learning, family
  '🎬',
  '🎮',
  '🎵',
  '⚽',
  '📚',
  '🎓',
  '🎁',
  '👶',
  '🐶',
  '🎉',
  // Money & tech & other
  '📱',
  '💻',
  '💳',
  '🏦',
  '💼',
  '💰',
  '📈',
  '🧾',
  '🤝',
  '❤️',
  '📦',
] as const;
