import {
  getBcp47Locale,
  type CurrencyCode,
  type DateFormatCode,
  type Language,
} from './i18n';

export interface CountryInfo {
  code: string;
  dialCode: string;
  nameFr: string;
  nameEn: string;
  defaultCurrency: CurrencyCode;
  defaultTimezone: string;
  defaultDateFormat: DateFormatCode;
}

export const COUNTRIES: CountryInfo[] = [
  // West & Central Africa (WAEMU / CEMAC) & North/East/South Africa
  { code: 'SN', dialCode: '+221', nameFr: 'Sénégal', nameEn: 'Senegal', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Dakar', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CI', dialCode: '+225', nameFr: 'Côte d’Ivoire', nameEn: 'Côte d’Ivoire', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Abidjan', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'ML', dialCode: '+223', nameFr: 'Mali', nameEn: 'Mali', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Bamako', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'BF', dialCode: '+226', nameFr: 'Burkina Faso', nameEn: 'Burkina Faso', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Ouagadougou', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'TG', dialCode: '+228', nameFr: 'Togo', nameEn: 'Togo', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Lome', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'BJ', dialCode: '+229', nameFr: 'Bénin', nameEn: 'Benin', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Porto-Novo', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'NE', dialCode: '+227', nameFr: 'Niger', nameEn: 'Niger', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Niamey', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'GW', dialCode: '+245', nameFr: 'Guinée-Bissau', nameEn: 'Guinea-Bissau', defaultCurrency: 'XOF', defaultTimezone: 'Africa/Bissau', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'GN', dialCode: '+224', nameFr: 'Guinée', nameEn: 'Guinea', defaultCurrency: 'USD', defaultTimezone: 'Africa/Conakry', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'MR', dialCode: '+222', nameFr: 'Mauritanie', nameEn: 'Mauritania', defaultCurrency: 'USD', defaultTimezone: 'Africa/Nouakchott', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CM', dialCode: '+237', nameFr: 'Cameroun', nameEn: 'Cameroon', defaultCurrency: 'EUR', defaultTimezone: 'Africa/Douala', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'GA', dialCode: '+241', nameFr: 'Gabon', nameEn: 'Gabon', defaultCurrency: 'EUR', defaultTimezone: 'Africa/Libreville', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CG', dialCode: '+242', nameFr: 'République du Congo', nameEn: 'Republic of the Congo', defaultCurrency: 'EUR', defaultTimezone: 'Africa/Brazzaville', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CD', dialCode: '+243', nameFr: 'Rép. dém. du Congo', nameEn: 'DR Congo', defaultCurrency: 'USD', defaultTimezone: 'Africa/Kinshasa', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'MA', dialCode: '+212', nameFr: 'Maroc', nameEn: 'Morocco', defaultCurrency: 'EUR', defaultTimezone: 'Africa/Casablanca', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'TN', dialCode: '+216', nameFr: 'Tunisie', nameEn: 'Tunisia', defaultCurrency: 'EUR', defaultTimezone: 'Africa/Tunis', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'DZ', dialCode: '+213', nameFr: 'Algérie', nameEn: 'Algeria', defaultCurrency: 'EUR', defaultTimezone: 'Africa/Algiers', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'EG', dialCode: '+20', nameFr: 'Égypte', nameEn: 'Egypt', defaultCurrency: 'USD', defaultTimezone: 'Africa/Cairo', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'NG', dialCode: '+234', nameFr: 'Nigeria', nameEn: 'Nigeria', defaultCurrency: 'USD', defaultTimezone: 'Africa/Lagos', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'GH', dialCode: '+233', nameFr: 'Ghana', nameEn: 'Ghana', defaultCurrency: 'USD', defaultTimezone: 'Africa/Accra', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'KE', dialCode: '+254', nameFr: 'Kenya', nameEn: 'Kenya', defaultCurrency: 'USD', defaultTimezone: 'Africa/Nairobi', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'RW', dialCode: '+250', nameFr: 'Rwanda', nameEn: 'Rwanda', defaultCurrency: 'USD', defaultTimezone: 'Africa/Kigali', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'ZA', dialCode: '+27', nameFr: 'Afrique du Sud', nameEn: 'South Africa', defaultCurrency: 'USD', defaultTimezone: 'Africa/Johannesburg', defaultDateFormat: 'YYYY-MM-DD' },

  // Europe
  { code: 'FR', dialCode: '+33', nameFr: 'France', nameEn: 'France', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Paris', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'BE', dialCode: '+32', nameFr: 'Belgique', nameEn: 'Belgium', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Brussels', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CH', dialCode: '+41', nameFr: 'Suisse', nameEn: 'Switzerland', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Zurich', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'LU', dialCode: '+352', nameFr: 'Luxembourg', nameEn: 'Luxembourg', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Luxembourg', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'GB', dialCode: '+44', nameFr: 'Royaume-Uni', nameEn: 'United Kingdom', defaultCurrency: 'EUR', defaultTimezone: 'Europe/London', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'IE', dialCode: '+353', nameFr: 'Irlande', nameEn: 'Ireland', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Dublin', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'DE', dialCode: '+49', nameFr: 'Allemagne', nameEn: 'Germany', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Berlin', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'ES', dialCode: '+34', nameFr: 'Espagne', nameEn: 'Spain', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Madrid', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'IT', dialCode: '+39', nameFr: 'Italie', nameEn: 'Italy', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Rome', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'PT', dialCode: '+351', nameFr: 'Portugal', nameEn: 'Portugal', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Lisbon', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'NL', dialCode: '+31', nameFr: 'Pays-Bas', nameEn: 'Netherlands', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Amsterdam', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'SE', dialCode: '+46', nameFr: 'Suède', nameEn: 'Sweden', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Stockholm', defaultDateFormat: 'YYYY-MM-DD' },
  { code: 'NO', dialCode: '+47', nameFr: 'Norvège', nameEn: 'Norway', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Oslo', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'PL', dialCode: '+48', nameFr: 'Pologne', nameEn: 'Poland', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Warsaw', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'TR', dialCode: '+90', nameFr: 'Turquie', nameEn: 'Turkey', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Istanbul', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'RU', dialCode: '+7', nameFr: 'Russie', nameEn: 'Russia', defaultCurrency: 'USD', defaultTimezone: 'Europe/Moscow', defaultDateFormat: 'DD/MM/YYYY' },

  // Americas
  { code: 'US', dialCode: '+1', nameFr: 'États-Unis', nameEn: 'United States', defaultCurrency: 'USD', defaultTimezone: 'America/New_York', defaultDateFormat: 'MM/DD/YYYY' },
  { code: 'CA', dialCode: '+1', nameFr: 'Canada', nameEn: 'Canada', defaultCurrency: 'USD', defaultTimezone: 'America/Toronto', defaultDateFormat: 'YYYY-MM-DD' },
  { code: 'MX', dialCode: '+52', nameFr: 'Mexique', nameEn: 'Mexico', defaultCurrency: 'USD', defaultTimezone: 'America/Mexico_City', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'BR', dialCode: '+55', nameFr: 'Brésil', nameEn: 'Brazil', defaultCurrency: 'USD', defaultTimezone: 'America/Sao_Paulo', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'AR', dialCode: '+54', nameFr: 'Argentine', nameEn: 'Argentina', defaultCurrency: 'USD', defaultTimezone: 'America/Argentina/Buenos_Aires', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CO', dialCode: '+57', nameFr: 'Colombie', nameEn: 'Colombia', defaultCurrency: 'USD', defaultTimezone: 'America/Bogota', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CL', dialCode: '+56', nameFr: 'Chili', nameEn: 'Chile', defaultCurrency: 'USD', defaultTimezone: 'America/Santiago', defaultDateFormat: 'DD/MM/YYYY' },

  // Middle East & Asia-Pacific
  { code: 'AE', dialCode: '+971', nameFr: 'Émirats arabes unis', nameEn: 'United Arab Emirates', defaultCurrency: 'USD', defaultTimezone: 'Asia/Dubai', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'SA', dialCode: '+966', nameFr: 'Arabie saoudite', nameEn: 'Saudi Arabia', defaultCurrency: 'USD', defaultTimezone: 'Asia/Riyadh', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'QA', dialCode: '+974', nameFr: 'Qatar', nameEn: 'Qatar', defaultCurrency: 'USD', defaultTimezone: 'Asia/Qatar', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'KW', dialCode: '+965', nameFr: 'Koweït', nameEn: 'Kuwait', defaultCurrency: 'USD', defaultTimezone: 'Asia/Kuwait', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'JO', dialCode: '+962', nameFr: 'Jordanie', nameEn: 'Jordan', defaultCurrency: 'USD', defaultTimezone: 'Asia/Amman', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'CN', dialCode: '+86', nameFr: 'Chine', nameEn: 'China', defaultCurrency: 'USD', defaultTimezone: 'Asia/Shanghai', defaultDateFormat: 'YYYY-MM-DD' },
  { code: 'JP', dialCode: '+81', nameFr: 'Japon', nameEn: 'Japan', defaultCurrency: 'USD', defaultTimezone: 'Asia/Tokyo', defaultDateFormat: 'YYYY-MM-DD' },
  { code: 'KR', dialCode: '+82', nameFr: 'Corée du Sud', nameEn: 'South Korea', defaultCurrency: 'USD', defaultTimezone: 'Asia/Seoul', defaultDateFormat: 'YYYY-MM-DD' },
  { code: 'IN', dialCode: '+91', nameFr: 'Inde', nameEn: 'India', defaultCurrency: 'USD', defaultTimezone: 'Asia/Kolkata', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'SG', dialCode: '+65', nameFr: 'Singapour', nameEn: 'Singapore', defaultCurrency: 'USD', defaultTimezone: 'Asia/Singapore', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'ID', dialCode: '+62', nameFr: 'Indonésie', nameEn: 'Indonesia', defaultCurrency: 'USD', defaultTimezone: 'Asia/Jakarta', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'MY', dialCode: '+60', nameFr: 'Malaisie', nameEn: 'Malaysia', defaultCurrency: 'USD', defaultTimezone: 'Asia/Kuala_Lumpur', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'TH', dialCode: '+66', nameFr: 'Thaïlande', nameEn: 'Thailand', defaultCurrency: 'USD', defaultTimezone: 'Asia/Bangkok', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'VN', dialCode: '+84', nameFr: 'Viêt Nam', nameEn: 'Vietnam', defaultCurrency: 'USD', defaultTimezone: 'Asia/Ho_Chi_Minh', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'AU', dialCode: '+61', nameFr: 'Australie', nameEn: 'Australia', defaultCurrency: 'USD', defaultTimezone: 'Australia/Sydney', defaultDateFormat: 'DD/MM/YYYY' },
  { code: 'NZ', dialCode: '+64', nameFr: 'Nouvelle-Zélande', nameEn: 'New Zealand', defaultCurrency: 'USD', defaultTimezone: 'Pacific/Auckland', defaultDateFormat: 'DD/MM/YYYY' },
];

const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

function getRegionDisplayNames(lang: Language): Intl.DisplayNames | null {
  const bcp47 = getBcp47Locale(lang);
  if (displayNamesCache.has(bcp47)) {
    return displayNamesCache.get(bcp47) ?? null;
  }
  try {
    const instance =
      typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames([bcp47], { type: 'region' })
        : null;
    displayNamesCache.set(bcp47, instance);
    return instance;
  } catch {
    displayNamesCache.set(bcp47, null);
    return null;
  }
}

export function getLocalizedCountryName(country: CountryInfo, lang: Language | string = 'fr'): string {
  const normalizedLang = (typeof lang === 'string' ? lang.trim().toLowerCase().split(/[-_]/)[0] : 'fr') as Language;
  if (normalizedLang === 'fr') return country.nameFr;
  if (normalizedLang === 'en') return country.nameEn;

  const formatter = getRegionDisplayNames(normalizedLang);
  if (formatter) {
    try {
      const translated = formatter.of(country.code);
      if (translated && translated.trim() && translated.toUpperCase() !== country.code) {
        return translated;
      }
    } catch {
      // Fallback below
    }
  }
  return country.nameEn;
}

function normalizeSearchToken(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function findCountryByCodeOrName(input?: string | null): CountryInfo | undefined {
  if (!input || !input.trim()) return undefined;
  const clean = normalizeSearchToken(input);
  const byIso = COUNTRIES.find((c) => c.code.toLowerCase() === clean);
  if (byIso) return byIso;

  return COUNTRIES.find((c) => {
    return (
      normalizeSearchToken(c.nameFr) === clean ||
      normalizeSearchToken(c.nameEn) === clean ||
      c.dialCode === input.trim()
    );
  });
}

export function getCountriesSorted(lang: Language | string = 'fr'): Array<CountryInfo & { localizedName: string }> {
  const locale = getBcp47Locale(lang);
  return COUNTRIES.map((c) => ({
    ...c,
    localizedName: getLocalizedCountryName(c, lang),
  })).sort((a, b) => a.localizedName.localeCompare(b.localizedName, locale));
}

export function getUniqueDialCodeOptions(lang: Language | string = 'fr'): Array<{
  dialCode: string;
  countryCode: string;
  label: string;
}> {
  return getCountriesSorted(lang).map((c) => ({
    dialCode: c.dialCode,
    countryCode: c.code,
    label: `${c.dialCode} · ${c.localizedName} (${c.code})`,
  }));
}

export function getDialCodeForCountry(codeOrName?: string | null, fallback = '+33'): string {
  const found = findCountryByCodeOrName(codeOrName);
  return found ? found.dialCode : fallback;
}

const DIAL_CODES_DESC = Array.from(new Set(COUNTRIES.map((c) => c.dialCode))).sort(
  (a, b) => b.length - a.length
);

export function splitPhoneWithDialCode(
  rawPhone?: string | null,
  fallbackDialCode = '+33'
): { dialCode: string; nationalNumber: string } {
  const trimmed = (rawPhone ?? '').trim();
  if (!trimmed) {
    return { dialCode: fallbackDialCode, nationalNumber: '' };
  }
  if (trimmed.startsWith('+')) {
    const compact = `+${trimmed.slice(1).replace(/[^\d]/g, '')}`;
    const matchedDial = DIAL_CODES_DESC.find((code) => compact.startsWith(code));
    if (matchedDial) {
      const restDigits = compact.slice(matchedDial.length);
      return {
        dialCode: matchedDial,
        nationalNumber: restDigits,
      };
    }
  }
  return {
    dialCode: fallbackDialCode,
    nationalNumber: trimmed,
  };
}

export function buildInternationalPhone(dialCode: string, nationalNumber: string): string {
  const cleanNum = nationalNumber.trim();
  if (!cleanNum) return '';
  if (cleanNum.startsWith('+')) return cleanNum;
  const cleanDial = dialCode.startsWith('+') ? dialCode.trim() : `+${dialCode.replace(/\D/g, '')}`;
  const digitsOnly = cleanNum.replace(/^0+/, '').replace(/[^\d\s-]/g, '').trim();
  if (!digitsOnly) return '';
  return `${cleanDial} ${digitsOnly}`;
}

export function inferDefaultCountryCodeFromTimezone(tz?: string | null): string {
  if (!tz || !tz.trim()) return 'FR';
  const cleanTz = tz.trim();
  const exact = COUNTRIES.find((c) => c.defaultTimezone.toLowerCase() === cleanTz.toLowerCase());
  if (exact) return exact.code;
  if (cleanTz.startsWith('America/')) return 'US';
  if (cleanTz.startsWith('Asia/')) return 'SG';
  if (cleanTz.startsWith('Australia/') || cleanTz.startsWith('Pacific/')) return 'AU';
  if (cleanTz.startsWith('Africa/')) return 'SN';
  return 'FR';
}
