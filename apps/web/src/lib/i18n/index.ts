import type { Locale as DateFnsLocale } from 'date-fns';
import { az as azDateFns } from 'date-fns/locale/az';
import { enUS as enDateFns } from 'date-fns/locale/en-US';
import { ru as ruDateFns } from 'date-fns/locale/ru';
import { createContext, useContext } from 'react';
import { az as azDayPicker } from 'react-day-picker/locale/az';
import { enUS as enDayPicker } from 'react-day-picker/locale/en-US';
import { ru as ruDayPicker } from 'react-day-picker/locale/ru';
import { az, type Messages } from './az';
import { en } from './en';
import { ru } from './ru';

export type { Messages };

export const LOCALES = ['az', 'en', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'az';

/** Each language's name in that language (the switcher shows them like this). */
export const LOCALE_NAMES: Record<Locale, string> = {
  az: 'Azərbaycan dili',
  en: 'English',
  ru: 'Русский',
};

const MESSAGES: Record<Locale, Messages> = { az, en, ru };

/** Formatting settings per language. */
export interface LocaleFormat {
  /** BCP 47 tag for Intl / toLocaleString. */
  tag: string;
  dateFns: DateFnsLocale;
  dayPicker: typeof azDayPicker;
  /** Month and weekday names are written in lower case mid-sentence (az, ru; not en). */
  lowercaseNames: boolean;
  /** Day headings in the list: [this year, another year]. */
  dayHeading: [string, string];
  /** The expense form's date field: [this year, another year]. */
  dateField: [string, string];
}

const FORMATS: Record<Locale, LocaleFormat> = {
  az: {
    tag: 'az-AZ',
    dateFns: azDateFns,
    dayPicker: azDayPicker,
    lowercaseNames: true,
    dayHeading: ['d MMMM, EEEE', 'd MMMM yyyy, EEEE'],
    dateField: ['d MMMM', 'd MMMM yyyy'],
  },
  en: {
    tag: 'en-US',
    dateFns: enDateFns,
    dayPicker: enDayPicker,
    lowercaseNames: false,
    dayHeading: ['EEEE, MMMM d', 'EEEE, MMMM d, yyyy'],
    dateField: ['MMMM d', 'MMMM d, yyyy'],
  },
  ru: {
    tag: 'ru-RU',
    dateFns: ruDateFns,
    dayPicker: ruDayPicker,
    lowercaseNames: true,
    dayHeading: ['d MMMM, EEEE', 'd MMMM yyyy, EEEE'],
    dateField: ['d MMMM', 'd MMMM yyyy'],
  },
};

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

// ---- The language being rendered ------------------------------------------------------

/**
 * The language currently on screen. Set by <I18nProvider> while it renders (before its
 * children), so plain functions called during rendering (date labels, error messages)
 * and later callbacks (toasts) use the same language as the components.
 */
let current: Locale = DEFAULT_LOCALE;

export function setRenderedLocale(locale: Locale) {
  current = locale;
}

/** Strings of the current language, for code outside components (helpers, callbacks). */
export const getT = (): Messages => MESSAGES[current];
export const getLocale = (): Locale => current;
export const getLocaleFormat = (): LocaleFormat => FORMATS[current];

// ---- React --------------------------------------------------------------------------

export const LocaleContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
}>({ locale: DEFAULT_LOCALE, setLocale: () => {} });

/** Strings of the current language. */
export function useT(): Messages {
  return MESSAGES[useContext(LocaleContext).locale];
}

/** The current language, its formats and a setter (Settings, language switcher). */
export function useLocale() {
  const { locale, setLocale } = useContext(LocaleContext);
  return { locale, setLocale, format: FORMATS[locale] };
}
