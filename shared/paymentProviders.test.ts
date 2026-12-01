import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PAYMENT_METHODS,
  buildAdminPayoutSummary,
  formatPayPalAmountValue,
  getMultiProviderReadiness,
  isTrustedProviderCheckoutUrl,
  isValidPaymentMethod,
  maskPhoneNumber,
  redactSensitiveValues,
  resolveProviderForMethod,
} from './paymentProviders.ts';

test('ALL_PAYMENT_METHODS strictly exposes only wave, orange_money, and paypal', () => {
  assert.deepEqual(ALL_PAYMENT_METHODS, ['wave', 'orange_money', 'paypal']);
  assert.equal(isValidPaymentMethod('wave'), true);
  assert.equal(isValidPaymentMethod('orange_money'), true);
  assert.equal(isValidPaymentMethod('paypal'), true);

  for (const removed of ['visa', 'mastercard', 'free_money', 'wizall', 'paytech', 'paydunya', 'cinetpay']) {
    assert.equal(isValidPaymentMethod(removed), false);
  }
});

test('getMultiProviderReadiness disables all 3 methods when no merchant credentials exist', () => {
  const readiness = getMultiProviderReadiness({}, 'https://nexus.sn');
  assert.equal(readiness.anyConfigured, false);
  assert.equal(readiness.merchantPayoutMode, 'direct_provider_settlement');
  assert.equal(readiness.methods.length, 3);

  for (const method of readiness.methods) {
    assert.equal(method.enabled, false);
    assert.equal(method.activeProvider, null);
    assert.deepEqual(method.availableProviders, []);
  }

  assert.equal(readiness.providers.wave.configured, false);
  assert.deepEqual(readiness.providers.wave.missingKeys, ['WAVE_API_KEY', 'WAVE_WEBHOOK_SECRET']);

  assert.equal(readiness.providers.orange_money.configured, false);
  assert.deepEqual(readiness.providers.orange_money.missingKeys, [
    'ORANGE_MONEY_CLIENT_ID',
    'ORANGE_MONEY_CLIENT_SECRET',
    'ORANGE_MONEY_MERCHANT_KEY',
  ]);
  assert.equal(
    readiness.providers.orange_money.webhookUrl,
    'https://nexus.sn/api/payments/orange_money/webhook'
  );

  assert.equal(readiness.providers.paypal.configured, false);
  assert.deepEqual(readiness.providers.paypal.missingKeys, [
    'PAYPAL_CLIENT_ID',
    'PAYPAL_CLIENT_SECRET',
    'PAYPAL_WEBHOOK_ID',
  ]);
  assert.equal(readiness.providers.paypal.webhookUrl, 'https://nexus.sn/api/payments/paypal/webhook');
});

test('getMultiProviderReadiness and resolveProviderForMethod enable each configured provider independently', () => {
  const waveOnly = getMultiProviderReadiness({
    WAVE_API_KEY: 'wave_key',
    WAVE_WEBHOOK_SECRET: 'wave_secret',
  });
  assert.equal(waveOnly.anyConfigured, true);
  assert.equal(waveOnly.methods.find((m) => m.method === 'wave')?.enabled, true);
  assert.equal(waveOnly.methods.find((m) => m.method === 'wave')?.activeProvider, 'wave');
  assert.equal(waveOnly.methods.find((m) => m.method === 'orange_money')?.enabled, false);
  assert.equal(waveOnly.methods.find((m) => m.method === 'paypal')?.enabled, false);

  const omOnly = getMultiProviderReadiness({
    ORANGE_MONEY_CLIENT_ID: 'om_id',
    ORANGE_MONEY_CLIENT_SECRET: 'om_secret',
    ORANGE_MONEY_MERCHANT_KEY: 'om_merchant',
  });
  assert.equal(omOnly.providers.orange_money.configured, true);
  assert.equal(omOnly.methods.find((m) => m.method === 'orange_money')?.enabled, true);
  assert.equal(omOnly.methods.find((m) => m.method === 'wave')?.enabled, false);
  assert.equal(omOnly.methods.find((m) => m.method === 'paypal')?.enabled, false);

  const paypalOnly = getMultiProviderReadiness({
    PAYPAL_CLIENT_ID: 'pp_id',
    PAYPAL_CLIENT_SECRET: 'pp_secret',
    PAYPAL_WEBHOOK_ID: 'pp_wh',
  });
  assert.equal(paypalOnly.providers.paypal.configured, true);
  assert.equal(paypalOnly.methods.find((m) => m.method === 'paypal')?.enabled, true);
  assert.equal(
    resolveProviderForMethod(
      {
        PAYPAL_CLIENT_ID: 'pp_id',
        PAYPAL_CLIENT_SECRET: 'pp_secret',
        PAYPAL_WEBHOOK_ID: 'pp_wh',
      },
      'paypal'
    ).provider,
    'paypal'
  );
  assert.equal(
    resolveProviderForMethod(
      {
        PAYPAL_CLIENT_ID: 'pp_id',
        PAYPAL_CLIENT_SECRET: 'pp_secret',
        PAYPAL_WEBHOOK_ID: 'pp_wh',
      },
      'orange_money'
    ).provider,
    null
  );
});

test('isTrustedProviderCheckoutUrl permits only official Wave, Orange Money, and PayPal HTTPS hosts', () => {
  assert.equal(isTrustedProviderCheckoutUrl('https://pay.wave.com/c/cos-123'), true);
  assert.equal(isTrustedProviderCheckoutUrl('https://mpayment.orange-money.com/sn/pay/tok'), true);
  assert.equal(isTrustedProviderCheckoutUrl('https://www.paypal.com/checkoutnow?token=abc'), true);
  assert.equal(isTrustedProviderCheckoutUrl('https://www.sandbox.paypal.com/checkoutnow?token=abc'), true);

  assert.equal(isTrustedProviderCheckoutUrl('http://pay.wave.com/c/cos-123'), false);
  assert.equal(isTrustedProviderCheckoutUrl('javascript:alert(1)'), false);
  assert.equal(isTrustedProviderCheckoutUrl('https://pay-wave.com/c/cos-123'), false);
  assert.equal(isTrustedProviderCheckoutUrl('https://paypal.com.evil.example/checkout'), false);
  assert.equal(isTrustedProviderCheckoutUrl('https://paytech.sn/payment/checkout/tok123'), false);
  assert.equal(isTrustedProviderCheckoutUrl(''), false);
  assert.equal(isTrustedProviderCheckoutUrl(null), false);
});

test('maskPhoneNumber, buildAdminPayoutSummary, and redactSensitiveValues protect private payout numbers and tokens', () => {
  const syntheticPhone = '770000123';
  assert.equal(maskPhoneNumber(syntheticPhone), '77••••123');
  assert.equal(maskPhoneNumber(`+221 ${syntheticPhone}`), '77••••123');
  assert.equal(maskPhoneNumber(''), 'Configuration requise');

  const unconfiguredSummary = buildAdminPayoutSummary({});
  assert.equal(unconfiguredSummary.payoutPhoneConfigured, false);
  assert.equal(unconfiguredSummary.pinStored, false);
  assert.equal(unconfiguredSummary.clientExposed, false);

  const configuredSummary = buildAdminPayoutSummary({
    MERCHANT_PAYOUT_PHONE: syntheticPhone,
  });
  assert.equal(configuredSummary.payoutPhoneConfigured, true);
  assert.equal(configuredSummary.maskedReceivingPhone, '77••••123');
  assert.equal(configuredSummary.maskedReceivingPhone.includes(syntheticPhone), false);
  assert.equal(configuredSummary.pinStored, false);
  assert.equal(configuredSummary.clientExposed, false);

  const redacted = redactSensitiveValues(
    `Bearer secret_tok_999 phone=${syntheticPhone} intl=+221 ${syntheticPhone}`,
    { MERCHANT_PAYOUT_PHONE: syntheticPhone }
  );
  assert.equal(redacted.includes(syntheticPhone), false);
  assert.equal(redacted.includes('secret_tok_999'), false);
  assert.ok(redacted.includes('Bearer [REDACTED]'));
});

test('formatPayPalAmountValue handles zero-decimal XOF and decimal currencies cleanly', () => {
  assert.deepEqual(formatPayPalAmountValue(5000, 'XOF'), {
    currencyCode: 'XOF',
    value: '5000',
  });
  assert.deepEqual(formatPayPalAmountValue(10, 'usd'), {
    currencyCode: 'USD',
    value: '10.00',
  });
});
