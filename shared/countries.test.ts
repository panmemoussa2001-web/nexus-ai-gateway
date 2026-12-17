import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInternationalPhone,
  COUNTRIES,
  findCountryByCodeOrName,
  getCountriesSorted,
  getDialCodeForCountry,
  getLocalizedCountryName,
  inferDefaultCountryCodeFromTimezone,
  splitPhoneWithDialCode,
} from './countries.ts';

test('COUNTRIES catalog contains valid unique ISO codes and + dial codes worldwide', () => {
  assert.ok(COUNTRIES.length >= 50);
  const isoSet = new Set(COUNTRIES.map((c) => c.code));
  assert.equal(isoSet.size, COUNTRIES.length);

  for (const c of COUNTRIES) {
    assert.match(c.code, /^[A-Z]{2}$/);
    assert.match(c.dialCode, /^\+\d{1,4}$/);
    assert.ok(c.nameFr.length > 0 && c.nameEn.length > 0);
  }

  assert.ok(findCountryByCodeOrName('SN'));
  assert.ok(findCountryByCodeOrName('FR'));
  assert.ok(findCountryByCodeOrName('US'));
  assert.ok(findCountryByCodeOrName('JP'));
  assert.ok(findCountryByCodeOrName('AE'));
  assert.ok(findCountryByCodeOrName('BR'));
});

test('Localized country names, lookup, and timezone inference support global users', () => {
  const france = findCountryByCodeOrName('France');
  assert.equal(france?.code, 'FR');
  assert.equal(france?.dialCode, '+33');

  const senegal = findCountryByCodeOrName('Sénégal');
  assert.equal(senegal?.code, 'SN');
  assert.equal(senegal?.dialCode, '+221');

  const japan = findCountryByCodeOrName('JP')!;
  assert.ok(getLocalizedCountryName(japan, 'fr').length > 0);
  assert.ok(getLocalizedCountryName(japan, 'ar').length > 0);
  assert.ok(getLocalizedCountryName(japan, 'ja').length > 0);

  const sortedEs = getCountriesSorted('es');
  assert.equal(sortedEs.length, COUNTRIES.length);
  assert.ok(sortedEs.every((c) => c.localizedName.length > 0));

  assert.equal(getDialCodeForCountry('DE'), '+49');
  assert.equal(inferDefaultCountryCodeFromTimezone('America/New_York'), 'US');
  assert.equal(inferDefaultCountryCodeFromTimezone('Asia/Tokyo'), 'JP');
  assert.equal(inferDefaultCountryCodeFromTimezone('Africa/Dakar'), 'SN');
});

test('International phone splitting and formatting preserve dialing codes cleanly', () => {
  assert.deepEqual(splitPhoneWithDialCode('+221 77 123 45 67', '+33'), {
    dialCode: '+221',
    nationalNumber: '771234567',
  });
  assert.deepEqual(splitPhoneWithDialCode('+33 6 12 34 56 78', '+221'), {
    dialCode: '+33',
    nationalNumber: '612345678',
  });
  assert.deepEqual(splitPhoneWithDialCode('612345678', '+33'), {
    dialCode: '+33',
    nationalNumber: '612345678',
  });
  assert.equal(buildInternationalPhone('+33', '06 12 34 56 78'), '+33 6 12 34 56 78');
  assert.equal(buildInternationalPhone('+1', '415 555 0100'), '+1 415 555 0100');
  assert.equal(buildInternationalPhone('+221', ''), '');
});
