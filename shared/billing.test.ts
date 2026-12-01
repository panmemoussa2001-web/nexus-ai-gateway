import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPeriodDaysIso,
  buildInvoiceLineItems,
  calculateExtraAgentQuote,
  calculatePlanMonthlyFcfa,
  daysUntilExpiry,
  DEFAULT_PLAN_CATALOG,
  formatFcfa,
  isSubscriptionExpired,
} from './billing.ts';

test('STARTER pricing calculation for 0, 1, 2, 3 AI agents (no free agents)', () => {
  const zero = calculatePlanMonthlyFcfa('STARTER', 0);
  assert.equal(zero.baseMonthlyFcfa, 5000);
  assert.equal(zero.includedAgents, 0);
  assert.equal(zero.billableExtraAgents, 0);
  assert.equal(zero.totalMonthlyFcfa, 5000);

  const one = calculatePlanMonthlyFcfa('STARTER', 1);
  assert.equal(one.billableExtraAgents, 1);
  assert.equal(one.extraAgentsTotalFcfa, 2000);
  assert.equal(one.totalMonthlyFcfa, 7000);

  const two = calculatePlanMonthlyFcfa('STARTER', 2);
  assert.equal(two.billableExtraAgents, 2);
  assert.equal(two.extraAgentsTotalFcfa, 4000);
  assert.equal(two.totalMonthlyFcfa, 9000);

  const three = calculatePlanMonthlyFcfa('STARTER', 3);
  assert.equal(three.billableExtraAgents, 3);
  assert.equal(three.extraAgentsTotalFcfa, 6000);
  assert.equal(three.totalMonthlyFcfa, 11000);
});

test('PRO pricing calculation for 0, 1, 2, 3, 5 AI agents (1 free included agent, never double-billed)', () => {
  const zero = calculatePlanMonthlyFcfa('PRO', 0);
  assert.equal(zero.baseMonthlyFcfa, 10000);
  assert.equal(zero.includedAgents, 1);
  assert.equal(zero.billableExtraAgents, 0);
  assert.equal(zero.totalMonthlyFcfa, 10000);

  const one = calculatePlanMonthlyFcfa('PRO', 1);
  assert.equal(one.billableExtraAgents, 0);
  assert.equal(one.extraAgentsTotalFcfa, 0);
  assert.equal(one.totalMonthlyFcfa, 10000);

  const two = calculatePlanMonthlyFcfa('PRO', 2);
  assert.equal(two.billableExtraAgents, 1);
  assert.equal(two.extraAgentsTotalFcfa, 2000);
  assert.equal(two.totalMonthlyFcfa, 12000);

  const three = calculatePlanMonthlyFcfa('PRO', 3);
  assert.equal(three.billableExtraAgents, 2);
  assert.equal(three.extraAgentsTotalFcfa, 4000);
  assert.equal(three.totalMonthlyFcfa, 14000);

  const five = calculatePlanMonthlyFcfa('PRO', 5);
  assert.equal(five.billableExtraAgents, 4);
  assert.equal(five.totalMonthlyFcfa, 18000);
});

test('calculateExtraAgentQuote computes exact delta and next monthly FCFA', () => {
  const starterQuote = calculateExtraAgentQuote('STARTER', 0, 1);
  assert.equal(starterQuote.currentMonthlyFcfa, 5000);
  assert.equal(starterQuote.immediateChargeFcfa, 2000);
  assert.equal(starterQuote.nextTotalAllowedAgents, 1);
  assert.equal(starterQuote.nextMonthlyFcfa, 7000);

  const proFirstExtra = calculateExtraAgentQuote('PRO', 0, 1);
  assert.equal(proFirstExtra.currentMonthlyFcfa, 10000);
  assert.equal(proFirstExtra.immediateChargeFcfa, 2000);
  assert.equal(proFirstExtra.nextTotalAllowedAgents, 2);
  assert.equal(proFirstExtra.nextMonthlyFcfa, 12000);
});

test('buildInvoiceLineItems and period helpers work accurately', () => {
  const pro = DEFAULT_PLAN_CATALOG.PRO;
  const items = buildInvoiceLineItems({
    planName: pro.name,
    planPriceFcfa: pro.monthlyPriceFcfa,
    includedAgents: pro.includedAgents,
    extraAgentsCount: 2,
    extraAgentUnitFcfa: pro.extraAgentPriceFcfa,
    paymentKind: 'subscription',
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].totalFcfa, 10000);
  assert.equal(items[1].totalFcfa, 4000);

  const baseMs = Date.parse('2026-06-01T00:00:00.000Z');
  const endIso = addPeriodDaysIso(baseMs, 30);
  assert.equal(isSubscriptionExpired(endIso, baseMs + 29 * 86_400_000), false);
  assert.equal(isSubscriptionExpired(endIso, baseMs + 31 * 86_400_000), true);
  assert.equal(daysUntilExpiry(endIso, baseMs + 27 * 86_400_000), 3);
  assert.ok(formatFcfa(12000, 'fr').includes('FCFA'));
});
