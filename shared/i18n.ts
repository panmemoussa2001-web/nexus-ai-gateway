export const SUPPORTED_LANGUAGE_CODES = [
  'fr',
  'en',
  'es',
  'pt',
  'de',
  'it',
  'ar',
  'zh',
  'ja',
  'tr',
  'ru',
] as const;

export type Language = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export type CurrencyCode = 'XOF' | 'EUR' | 'USD';

export type DateFormatCode = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

export interface LanguageMetadata {
  code: Language;
  nativeLabel: string;
  englishLabel: string;
  dir: 'ltr' | 'rtl';
  bcp47: string;
}

export const LANGUAGE_METADATA: Record<Language, LanguageMetadata> = {
  fr: {
    code: 'fr',
    nativeLabel: 'Français',
    englishLabel: 'French',
    dir: 'ltr',
    bcp47: 'fr-FR',
  },
  en: {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    dir: 'ltr',
    bcp47: 'en-US',
  },
  es: {
    code: 'es',
    nativeLabel: 'Español',
    englishLabel: 'Spanish',
    dir: 'ltr',
    bcp47: 'es-ES',
  },
  pt: {
    code: 'pt',
    nativeLabel: 'Português',
    englishLabel: 'Portuguese',
    dir: 'ltr',
    bcp47: 'pt-PT',
  },
  de: {
    code: 'de',
    nativeLabel: 'Deutsch',
    englishLabel: 'German',
    dir: 'ltr',
    bcp47: 'de-DE',
  },
  it: {
    code: 'it',
    nativeLabel: 'Italiano',
    englishLabel: 'Italian',
    dir: 'ltr',
    bcp47: 'it-IT',
  },
  ar: {
    code: 'ar',
    nativeLabel: 'العربية',
    englishLabel: 'Arabic',
    dir: 'rtl',
    bcp47: 'ar-SA',
  },
  zh: {
    code: 'zh',
    nativeLabel: '中文',
    englishLabel: 'Chinese',
    dir: 'ltr',
    bcp47: 'zh-CN',
  },
  ja: {
    code: 'ja',
    nativeLabel: '日本語',
    englishLabel: 'Japanese',
    dir: 'ltr',
    bcp47: 'ja-JP',
  },
  tr: {
    code: 'tr',
    nativeLabel: 'Türkçe',
    englishLabel: 'Turkish',
    dir: 'ltr',
    bcp47: 'tr-TR',
  },
  ru: {
    code: 'ru',
    nativeLabel: 'Русский',
    englishLabel: 'Russian',
    dir: 'ltr',
    bcp47: 'ru-RU',
  },
};

export const SUPPORTED_LANGUAGES: LanguageMetadata[] = SUPPORTED_LANGUAGE_CODES.map(
  (code) => LANGUAGE_METADATA[code]
);

export const CURRENCY_OPTIONS: Array<{
  code: CurrencyCode;
  symbol: string;
  label: string;
}> = [
  { code: 'XOF', symbol: 'FCFA', label: 'XOF — Franc CFA (BCEAO)' },
  { code: 'EUR', symbol: '€', label: 'EUR — Euro' },
  { code: 'USD', symbol: '$', label: 'USD — US Dollar' },
];

export const DATE_FORMAT_OPTIONS: DateFormatCode[] = [
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'YYYY-MM-DD',
];

export const TIMEZONE_OPTIONS: string[] = [
  'UTC',
  'Africa/Dakar',
  'Africa/Abidjan',
  'Africa/Casablanca',
  'Africa/Lagos',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Europe/Paris',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Lisbon',
  'Europe/Istanbul',
  'Europe/Moscow',
  'America/New_York',
  'America/Toronto',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function normalizeLanguage(raw?: string | null, fallback: Language = 'fr'): Language {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return fallback;
  const base = cleaned.split(/[-_]/)[0];
  if ((SUPPORTED_LANGUAGE_CODES as readonly string[]).includes(base)) {
    return base as Language;
  }
  return fallback;
}

export function isRtlLanguage(lang?: string | null): boolean {
  return normalizeLanguage(lang) === 'ar';
}

export function getLanguageDirection(lang?: string | null): 'rtl' | 'ltr' {
  return isRtlLanguage(lang) ? 'rtl' : 'ltr';
}

export function getBcp47Locale(lang?: string | null): string {
  return LANGUAGE_METADATA[normalizeLanguage(lang)].bcp47;
}

export function normalizeCurrency(raw?: string | null, fallback: CurrencyCode = 'XOF'): CurrencyCode {
  if (!raw || typeof raw !== 'string') return fallback;
  const upper = raw.trim().toUpperCase();
  if (upper === 'XOF' || upper === 'FCFA') return 'XOF';
  if (upper === 'EUR') return 'EUR';
  if (upper === 'USD') return 'USD';
  return fallback;
}

export function normalizeDateFormat(
  raw?: string | null,
  fallback: DateFormatCode = 'DD/MM/YYYY'
): DateFormatCode {
  if (!raw || typeof raw !== 'string') return fallback;
  const upper = raw.trim().toUpperCase();
  if (upper === 'DD/MM/YYYY' || upper === 'MM/DD/YYYY' || upper === 'YYYY-MM-DD') {
    return upper;
  }
  return fallback;
}

export function normalizeTimezone(raw?: string | null, fallback = 'Africa/Dakar'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const candidate = raw.trim().slice(0, 80);
  if (!candidate) return fallback;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return fallback;
  }
}

export function formatNumberWithLocale(
  value: number,
  lang?: string | null,
  options?: Intl.NumberFormatOptions
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const locale = getBcp47Locale(lang);
  try {
    return new Intl.NumberFormat(locale, options).format(safe);
  } catch {
    return String(safe);
  }
}

export function formatDateWithLocale(
  isoInput: string | number | Date | null | undefined,
  options?: {
    language?: string | null;
    timezone?: string | null;
    dateFormat?: DateFormatCode | string | null;
    includeTime?: boolean;
  }
): string {
  if (!isoInput) return '—';
  const date = isoInput instanceof Date ? isoInput : new Date(isoInput);
  if (Number.isNaN(date.getTime())) return '—';

  const tz = normalizeTimezone(options?.timezone, 'UTC');
  const fmt = normalizeDateFormat(options?.dateFormat, 'DD/MM/YYYY');
  const includeTime = options?.includeTime ?? false;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const lookup = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = lookup('year');
  const month = lookup('month');
  const day = lookup('day');
  const hour = lookup('hour');
  const minute = lookup('minute');

  const dateStr =
    fmt === 'YYYY-MM-DD'
      ? `${year}-${month}-${day}`
      : fmt === 'MM/DD/YYYY'
        ? `${month}/${day}/${year}`
        : `${day}/${month}/${year}`;

  return includeTime ? `${dateStr} ${hour}:${minute}` : dateStr;
}
