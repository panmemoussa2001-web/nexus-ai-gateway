import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PAYMENT_METHODS,
  PAYPAL_LIVE_API_BASE,
  PAYPAL_SANDBOX_API_BASE,
  buildAdminPayoutSummary,
  convertFcfaForPayPal,
  formatPayPalAmountValue,
  getMultiProviderReadiness,
  isPayPalSupportedCurrency,
  isTrustedPayPalCertUrl,
  isTrustedProviderCheckoutUrl,
  isValidPaymentMethod,
  maskPhoneNumber,
  redactSensitiveValues,
  resolvePayPalApiBase,
  resolvePayPalCheckoutCurrency,
  resolvePayPalCredentials,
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
  ]);
  assert.equal(readiness.providers.paypal.webhookConfigured, false);
  assert.equal(readiness.providers.paypal.environment, 'sandbox');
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

  // PayPal Sandbox checkout & capture only requires PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET (PAYPAL_WEBHOOK_ID optional)
  const paypalNoWebhook = getMultiProviderReadiness({
    PAYPAL_CLIENT_ID: 'pp_id',
    PAYPAL_CLIENT_SECRET: 'pp_secret',
  });
  assert.equal(paypalNoWebhook.providers.paypal.configured, true);
  assert.equal(paypalNoWebhook.providers.paypal.webhookConfigured, false);
  assert.equal(paypalNoWebhook.providers.paypal.environment, 'sandbox');
  assert.equal(paypalNoWebhook.methods.find((m) => m.method === 'paypal')?.enabled, true);

  const paypalWithWebhook = getMultiProviderReadiness({
    PAYPAL_CLIENT_ID: 'pp_id',
    PAYPAL_CLIENT_SECRET: 'pp_secret',
    PAYPAL_WEBHOOK_ID: 'pp_wh',
  });
  assert.equal(paypalWithWebhook.providers.paypal.configured, true);
  assert.equal(paypalWithWebhook.providers.paypal.webhookConfigured, true);
  assert.equal(paypalWithWebhook.methods.find((m) => m.method === 'paypal')?.enabled, true);
  assert.equal(
    resolveProviderForMethod(
      {
        PAYPAL_CLIENT_ID: 'pp_id',
        PAYPAL_CLIENT_SECRET: 'pp_secret',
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
      },
      'orange_money'
    ).provider,
    null
  );

  // Strictly separates Sandbox and Live PayPal API bases
  assert.equal(resolvePayPalApiBase(), PAYPAL_SANDBOX_API_BASE);
  assert.equal(resolvePayPalApiBase('sandbox'), PAYPAL_SANDBOX_API_BASE);
  assert.equal(resolvePayPalApiBase('live'), PAYPAL_LIVE_API_BASE);
});

test('resolvePayPalCredentials strictly separates Live and Sandbox secrets without ever mixing or falling back', () => {
  const allFourEnv = {
    PAYPAL_CLIENT_ID: 'sb_id',
    PAYPAL_CLIENT_SECRET: 'sb_secret',
    PAYPAL_WEBHOOK_ID: 'sb_wh',
    PAYPAL_LIVE_CLIENT_ID: 'live_id',
    PAYPAL_LIVE_CLIENT_SECRET: 'live_secret',
    PAYPAL_LIVE_WEBHOOK_ID: 'live_wh',
  };

  // No explicit PAYPAL_ENV: selects Live when both Live credentials exist
  const autoLive = resolvePayPalCredentials(allFourEnv);
  assert.equal(autoLive.environment, 'live');
  assert.equal(autoLive.apiBase, PAYPAL_LIVE_API_BASE);
  assert.equal(autoLive.clientId, 'live_id');
  assert.equal(autoLive.clientSecret, 'live_secret');
  assert.equal(autoLive.webhookId, 'live_wh');
  assert.equal(autoLive.configured, true);
  assert.equal(autoLive.sandboxConfigured, true);
  assert.equal(autoLive.liveConfigured, true);

  // Explicit PAYPAL_ENV='sandbox': uses Sandbox only
  const forcedSandbox = resolvePayPalCredentials({ ...allFourEnv, PAYPAL_ENV: 'sandbox' });
  assert.equal(forcedSandbox.environment, 'sandbox');
  assert.equal(forcedSandbox.apiBase, PAYPAL_SANDBOX_API_BASE);
  assert.equal(forcedSandbox.clientId, 'sb_id');
  assert.equal(forcedSandbox.clientSecret, 'sb_secret');
  assert.equal(forcedSandbox.webhookId, 'sb_wh');

  // Explicit PAYPAL_ENV='live' with ONLY Sandbox creds: MUST stay unconfigured (never fall back!)
  const liveMissingCreds = resolvePayPalCredentials({
    PAYPAL_ENV: 'live',
    PAYPAL_CLIENT_ID: 'sb_id',
    PAYPAL_CLIENT_SECRET: 'sb_secret',
  });
  assert.equal(liveMissingCreds.environment, 'live');
  assert.equal(liveMissingCreds.apiBase, PAYPAL_LIVE_API_BASE);
  assert.equal(liveMissingCreds.configured, false);
  assert.equal(liveMissingCreds.clientId, '');
  assert.deepEqual(liveMissingCreds.missingKeys, ['PAYPAL_LIVE_CLIENT_ID', 'PAYPAL_LIVE_CLIENT_SECRET']);

  // Certificate URL validation strictly blocks wrong host or cross-environment certs
  assert.equal(
    isTrustedPayPalCertUrl('https://api.paypal.com/v1/notifications/certs/CERT-1', 'live'),
    true
  );
  assert.equal(
    isTrustedPayPalCertUrl('https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1', 'live'),
    false
  );
  assert.equal(
    isTrustedPayPalCertUrl('https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1', 'sandbox'),
    true
  );
  assert.equal(
    isTrustedPayPalCertUrl('https://api.paypal.com/v1/notifications/certs/CERT-1', 'sandbox'),
    false
  );
  assert.equal(
    isTrustedPayPalCertUrl('https://evil.example/v1/notifications/certs/CERT-1', 'live'),
    false
  );

  // Redaction covers Live secrets too
  const redacted = redactSensitiveValues('Error with live_secret and sb_secret', allFourEnv);
  assert.equal(redacted.includes('live_secret'), false);
  assert.equal(redacted.includes('sb_secret'), false);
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

test('PayPal rejects unsupported XOF and converts FCFA cleanly to EUR, USD, and supported currencies', () => {
  assert.equal(isPayPalSupportedCurrency('EUR'), true);
  assert.equal(isPayPalSupportedCurrency('usd'), true);
  assert.equal(isPayPalSupportedCurrency('GBP'), true);
  assert.equal(isPayPalSupportedCurrency('XOF'), false);

  assert.equal(resolvePayPalCheckoutCurrency(undefined, 'XOF'), 'EUR');
  assert.equal(resolvePayPalCheckoutCurrency('USD', 'EUR'), 'USD');
  assert.equal(resolvePayPalCheckoutCurrency('XOF', 'USD'), 'USD');

  assert.deepEqual(convertFcfaForPayPal(5000, 'EUR'), {
    currencyCode: 'EUR',
    amountValue: 7.62,
    value: '7.62',
  });
  assert.deepEqual(convertFcfaForPayPal(10000, 'USD'), {
    currencyCode: 'USD',
    amountValue: 16.67,
    value: '16.67',
  });
  assert.deepEqual(convertFcfaForPayPal(2000, 'XOF', 'XOF'), {
    currencyCode: 'EUR',
    amountValue: 3.05,
    value: '3.05',
  });
});
