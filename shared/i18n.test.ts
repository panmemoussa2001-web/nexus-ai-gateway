import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCY_OPTIONS,
  DATE_FORMAT_OPTIONS,
  formatDateWithLocale,
  getBcp47Locale,
  getLanguageDirection,
  isRtlLanguage,
  LANGUAGE_METADATA,
  normalizeCurrency,
  normalizeDateFormat,
  normalizeLanguage,
  normalizeTimezone,
  SUPPORTED_LANGUAGE_CODES,
} from './i18n.ts';
import {
  CONVERSION_RATES_FROM_XOF,
  convertFromFcfa,
  formatFcfa,
  formatMoney,
} from './billing.ts';
import {
  ENTERPRISE_RBAC_LIST,
  ENTERPRISE_RBAC_PROFILES,
  formatOrgRoleLabel,
  getRbacProfileLabel,
  inferRbacProfileFromAccess,
  isValidRbacProfile,
  resolveRbacAccessPatch,
} from './rbac.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import { getUiCopy } from '../src/i18n/uiCopy.ts';

test('11 supported international languages, RTL detection, and translation packs are complete', () => {
  assert.equal(SUPPORTED_LANGUAGE_CODES.length, 11);
  assert.deepEqual(
    [...SUPPORTED_LANGUAGE_CODES],
    ['fr', 'en', 'es', 'pt', 'de', 'it', 'ar', 'zh', 'ja', 'tr', 'ru']
  );

  for (const code of SUPPORTED_LANGUAGE_CODES) {
    assert.ok(LANGUAGE_METADATA[code], `Missing metadata for ${code}`);
    assert.ok(TRANSLATIONS[code], `Missing translation pack for ${code}`);
    assert.ok(TRANSLATIONS[code].nav.landing.length > 0);
    assert.ok(TRANSLATIONS[code].landing.headline.length > 0);
    assert.ok(TRANSLATIONS[code].dashboard.title.length > 0);
    assert.ok(TRANSLATIONS[code].settings.languageLabel.length > 0);
    assert.ok(TRANSLATIONS[code].account.signInTab.length > 0);
    assert.ok(TRANSLATIONS[code].saas.plansTitle.length > 0);
    assert.ok(getUiCopy(code).smsUnavailableNotice.length > 0);
    assert.ok(getUiCopy(code).paypalPreCheckoutSummary.length > 0);
  }

  // Major requested languages must not fall back to English for core navigation & settings
  for (const code of ['fr', 'es', 'pt', 'de', 'ar', 'zh', 'ja'] as const) {
    assert.notEqual(TRANSLATIONS[code].settings.languageLabel, TRANSLATIONS.en.settings.languageLabel);
    assert.notEqual(TRANSLATIONS[code].dashboard.title, TRANSLATIONS.en.dashboard.title);
    assert.notEqual(TRANSLATIONS[code].saas.plansTitle, TRANSLATIONS.en.saas.plansTitle);
  }

  assert.equal(normalizeLanguage('ar-SA'), 'ar');
  assert.equal(normalizeLanguage('JA_jp'), 'ja');
  assert.equal(normalizeLanguage('pt-BR'), 'pt');
  assert.equal(normalizeLanguage('xx-INVALID', 'en'), 'en');

  assert.equal(isRtlLanguage('ar'), true);
  assert.equal(getLanguageDirection('ar'), 'rtl');
  assert.equal(isRtlLanguage('fr'), false);
  assert.equal(getLanguageDirection('fr'), 'ltr');
  assert.equal(getBcp47Locale('ar'), 'ar-SA');
  assert.equal(getBcp47Locale('zh'), 'zh-CN');
});

test('Currency, timezone, and date format normalization & locale date formatting work accurately', () => {
  assert.equal(CURRENCY_OPTIONS.length, 3);
  assert.deepEqual(DATE_FORMAT_OPTIONS, ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']);

  assert.equal(normalizeCurrency('fcfa'), 'XOF');
  assert.equal(normalizeCurrency('eur'), 'EUR');
  assert.equal(normalizeCurrency('USD'), 'USD');
  assert.equal(normalizeCurrency('GBP', 'XOF'), 'XOF');

  assert.equal(normalizeDateFormat('mm/dd/yyyy'), 'MM/DD/YYYY');
  assert.equal(normalizeDateFormat('yyyy-mm-dd'), 'YYYY-MM-DD');
  assert.equal(normalizeDateFormat('invalid', 'DD/MM/YYYY'), 'DD/MM/YYYY');

  assert.equal(normalizeTimezone('Europe/Paris'), 'Europe/Paris');
  assert.equal(normalizeTimezone('Invalid/Zone', 'Africa/Dakar'), 'Africa/Dakar');

  const sampleIso = '2026-12-14T15:30:00.000Z';
  assert.equal(
    formatDateWithLocale(sampleIso, {
      timezone: 'UTC',
      dateFormat: 'DD/MM/YYYY',
      includeTime: true,
    }),
    '14/12/2026 15:30'
  );
  assert.equal(
    formatDateWithLocale(sampleIso, {
      timezone: 'UTC',
      dateFormat: 'MM/DD/YYYY',
    }),
    '12/14/2026'
  );
  assert.equal(
    formatDateWithLocale(sampleIso, {
      timezone: 'America/New_York',
      dateFormat: 'YYYY-MM-DD',
      includeTime: true,
    }),
    '2026-12-14 10:30'
  );
  assert.equal(formatDateWithLocale(null), '—');
});

test('Multi-currency conversion and formatting from canonical XOF work for XOF, EUR, and USD', () => {
  assert.equal(CONVERSION_RATES_FROM_XOF.XOF, 1);
  assert.equal(CONVERSION_RATES_FROM_XOF.EUR, 655.957);
  assert.equal(CONVERSION_RATES_FROM_XOF.USD, 600);

  assert.equal(convertFromFcfa(10000, 'XOF'), 10000);
  // 10000 / 655.957 = 15.2449... -> 15.24 EUR
  assert.equal(convertFromFcfa(10000, 'EUR'), 15.24);
  // 12000 / 600 = 20.00 USD
  assert.equal(convertFromFcfa(12000, 'USD'), 20);

  assert.ok(formatFcfa(5000, 'fr').includes('FCFA'));
  const eurStr = formatMoney(655957, 'EUR', 'en');
  assert.ok(eurStr.includes('€') || eurStr.includes('EUR'));
  const usdStr = formatMoney(6000, 'USD', 'en');
  assert.ok(usdStr.includes('$') || usdStr.includes('USD'));
});

test('4-role Enterprise RBAC matrix resolves, infers, and labels all roles accurately', () => {
  assert.equal(ENTERPRISE_RBAC_LIST.length, 4);
  assert.equal(isValidRbacProfile('admin'), true);
  assert.equal(isValidRbacProfile('security_officer'), true);
  assert.equal(isValidRbacProfile('operator'), true);
  assert.equal(isValidRbacProfile('viewer'), true);
  assert.equal(isValidRbacProfile('superuser'), false);

  const secPatch = resolveRbacAccessPatch('security_officer');
  assert.equal(secPatch.role, 'client');
  assert.equal(secPatch.permissions.canManageAgents, false);
  assert.equal(secPatch.permissions.canEditPolicies, true);
  assert.equal(secPatch.permissions.canSimulate, true);
  assert.equal(secPatch.permissions.canReviewApprovals, true);
  assert.equal(inferRbacProfileFromAccess(secPatch.role, secPatch.permissions), 'security_officer');

  const opPatch = resolveRbacAccessPatch('operator');
  assert.equal(opPatch.role, 'client');
  assert.equal(opPatch.permissions.canManageAgents, true);
  assert.equal(opPatch.permissions.canEditPolicies, false);
  assert.equal(opPatch.permissions.canSimulate, true);
  assert.equal(opPatch.permissions.canReviewApprovals, false);
  assert.equal(inferRbacProfileFromAccess(opPatch.role, opPatch.permissions), 'operator');

  const viewPatch = resolveRbacAccessPatch('viewer');
  assert.equal(viewPatch.role, 'client');
  assert.deepEqual(viewPatch.permissions, {
    canManageAgents: false,
    canEditPolicies: false,
    canSimulate: false,
    canReviewApprovals: false,
  });
  assert.equal(inferRbacProfileFromAccess(viewPatch.role, viewPatch.permissions), 'viewer');

  const admPatch = resolveRbacAccessPatch('admin');
  assert.equal(admPatch.role, 'admin');
  assert.equal(inferRbacProfileFromAccess(admPatch.role, admPatch.permissions), 'admin');

  // Custom permission combination detects 'custom'
  assert.equal(
    inferRbacProfileFromAccess('client', {
      canManageAgents: true,
      canEditPolicies: true,
      canSimulate: true,
      canReviewApprovals: false,
    }),
    'custom'
  );

  assert.equal(ENTERPRISE_RBAC_PROFILES.security_officer.capabilities.includes('approval:review'), true);
  assert.equal(getRbacProfileLabel('viewer', 'fr'), 'Auditeur / Lecteur');
  assert.equal(formatOrgRoleLabel('owner', 'en'), 'Owner');
  assert.equal(formatOrgRoleLabel('operator', 'en'), 'AI Operator');
});
