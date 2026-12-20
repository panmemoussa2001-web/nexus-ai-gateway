import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeSqliteAdapter } from '../server/sqliteStore.ts';
import { NexusAuthService } from '../shared/authCore.ts';
import { NexusSaasService } from '../shared/saasService.ts';
import { NexusMonetizationService } from '../shared/monetizationService.ts';
import { type PaymentEnvConfig } from '../shared/paymentProviders.ts';
import { signWavePayload, type FetchLike } from '../shared/waveService.ts';

interface MockWaveState {
  sessions: Record<
    string,
    {
      id: string;
      wave_launch_url: string;
      checkout_status: 'open' | 'complete' | 'expired';
      payment_status: 'processing' | 'cancelled' | 'succeeded';
      amount: string;
      currency: string;
      client_reference: string;
      when_completed?: string;
    }
  >;
  seq: number;
}

interface MockDirectProviderState {
  orangeMoneyOrders: Record<
    string,
    {
      payToken: string;
      notifToken: string;
      orderId: string;
      amount: number;
      status: 'INITIATED' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'EXPIRED';
      txnid?: string;
    }
  >;
  paypalOrders: Record<
    string,
    {
      orderId: string;
      referenceId: string;
      amountValue: string;
      currencyCode: string;
      status: 'CREATED' | 'APPROVED' | 'COMPLETED';
      captureId: string | null;
      captureStatus?: 'COMPLETED' | 'DECLINED';
      simulateCaptureDecline?: boolean;
      refunded: boolean;
    }
  >;
  paypalCalls: Array<{ method: string; url: string; authHeader: string }>;
  seq: number;
}

function createSaasHarness(options?: {
  waveConfigured?: boolean;
  paymentEnv?: PaymentEnvConfig;
  initialNowMs?: number;
}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-saas-test-'));
  const dbFilePath = path.join(dir, 'nexus-saas.db');
  const adapter = new NodeSqliteAdapter(dbFilePath);

  let currentNowMs = options?.initialNowMs ?? Date.parse('2026-05-01T10:00:00.000Z');
  const waveMock: MockWaveState = { sessions: {}, seq: 0 };
  const directMock: MockDirectProviderState = {
    orangeMoneyOrders: {},
    paypalOrders: {},
    paypalCalls: [],
    seq: 0,
  };
  const webhookSecret = 'whsec_test_nexus_wave_secret_2026';
  const apiKey = 'wave_sn_prod_test_key_2026';

  const fetchFn: FetchLike = async (url, init) => {
    const method = (init?.method || 'GET').toUpperCase();
    if (url.endsWith('/checkout/sessions') && method === 'POST') {
      const reqBody = JSON.parse(String(init?.body || '{}')) as {
        amount: string;
        currency: string;
        client_reference: string;
      };
      waveMock.seq += 1;
      const id = `cos-wave-mock-${waveMock.seq}`;
      const session = {
        id,
        wave_launch_url: `https://pay.wave.com/c/${id}`,
        checkout_status: 'open' as const,
        payment_status: 'processing' as const,
        amount: reqBody.amount,
        currency: reqBody.currency,
        client_reference: reqBody.client_reference,
      };
      waveMock.sessions[id] = session;
      return new Response(JSON.stringify(session), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/checkout/sessions/') && method === 'GET') {
      const id = decodeURIComponent(url.split('/checkout/sessions/')[1]);
      const session = waveMock.sessions[id];
      if (!session) {
        return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }
      return new Response(JSON.stringify(session), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Orange Money OAuth token
    if (url === 'https://api.orange.com/oauth/v3/token' && method === 'POST') {
      return new Response(JSON.stringify({ access_token: 'om_test_access_token', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Orange Money SN Web Payment initialize
    if (url.includes('/orange-money-webpay/') && url.endsWith('/webpayment') && method === 'POST') {
      const reqBody = JSON.parse(String(init?.body || '{}')) as {
        order_id: string;
        amount: number;
      };
      directMock.seq += 1;
      const payToken = `om-pay-tok-${directMock.seq}`;
      const notifToken = `om-notif-secret-${directMock.seq}`;
      directMock.orangeMoneyOrders[payToken] = {
        payToken,
        notifToken,
        orderId: reqBody.order_id,
        amount: reqBody.amount,
        status: 'INITIATED',
      };
      return new Response(
        JSON.stringify({
          pay_token: payToken,
          notif_token: notifToken,
          payment_url: `https://mpayment.orange-money.com/sn/pay/${payToken}`,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Orange Money SN transactionstatus check
    if (url.includes('/orange-money-webpay/') && url.endsWith('/transactionstatus') && method === 'POST') {
      const reqBody = JSON.parse(String(init?.body || '{}')) as { pay_token: string };
      const order = directMock.orangeMoneyOrders[reqBody.pay_token];
      if (!order) {
        return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          status: order.status,
          order_id: order.orderId,
          txnid: order.txnid ?? `OMTXN-${directMock.seq}`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // PayPal OAuth token
    if (url.endsWith('/v1/oauth2/token') && method === 'POST') {
      const authHeader = new Headers(init?.headers).get('authorization') ?? '';
      directMock.paypalCalls.push({ method, url, authHeader });
      return new Response(JSON.stringify({ access_token: 'paypal_test_access_token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // PayPal Orders v2 create
    if (url.endsWith('/v2/checkout/orders') && method === 'POST') {
      directMock.paypalCalls.push({ method, url, authHeader: '' });
      const reqBody = JSON.parse(String(init?.body || '{}')) as {
        purchase_units: Array<{
          reference_id: string;
          amount: { currency_code: string; value: string };
        }>;
      };
      directMock.seq += 1;
      const orderId = `PP-ORDER-${directMock.seq}`;
      const unit = reqBody.purchase_units[0];
      const isLiveUrl = url.startsWith('https://api-m.paypal.com/');
      directMock.paypalOrders[orderId] = {
        orderId,
        referenceId: unit.reference_id,
        amountValue: unit.amount.value,
        currencyCode: unit.amount.currency_code,
        status: 'CREATED',
        captureId: null,
        refunded: false,
      };
      return new Response(
        JSON.stringify({
          id: orderId,
          status: 'PAYER_ACTION_REQUIRED',
          links: [
            {
              rel: 'payer-action',
              href: isLiveUrl
                ? `https://www.paypal.com/checkoutnow?token=${orderId}`
                : `https://www.sandbox.paypal.com/checkoutnow?token=${orderId}`,
            },
          ],
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // PayPal Orders v2 capture
    if (url.includes('/v2/checkout/orders/') && url.endsWith('/capture') && method === 'POST') {
      const orderId = decodeURIComponent(
        url.split('/v2/checkout/orders/')[1].replace('/capture', '')
      );
      const order = directMock.paypalOrders[orderId];
      if (!order) {
        return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }
      directMock.seq += 1;
      if (order.simulateCaptureDecline) {
        order.captureId = order.captureId || `PP-CAP-DECLINED-${directMock.seq}`;
        order.captureStatus = 'DECLINED';
        return new Response(
          JSON.stringify({
            id: order.orderId,
            status: 'COMPLETED',
            purchase_units: [
              {
                reference_id: order.referenceId,
                custom_id: order.referenceId,
                payments: {
                  captures: [
                    {
                      id: order.captureId,
                      status: 'DECLINED',
                      amount: {
                        currency_code: order.currencyCode,
                        value: order.amountValue,
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      order.status = 'COMPLETED';
      order.captureStatus = 'COMPLETED';
      order.captureId = order.captureId || `PP-CAP-${directMock.seq}`;
      return new Response(
        JSON.stringify({
          id: order.orderId,
          status: 'COMPLETED',
          purchase_units: [
            {
              reference_id: order.referenceId,
              custom_id: order.referenceId,
              payments: {
                captures: [
                  {
                    id: order.captureId,
                    status: 'COMPLETED',
                    amount: {
                      currency_code: order.currencyCode,
                      value: order.amountValue,
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // PayPal Orders v2 inspect
    if (url.includes('/v2/checkout/orders/') && method === 'GET') {
      const orderId = decodeURIComponent(url.split('/v2/checkout/orders/')[1]);
      const order = directMock.paypalOrders[orderId];
      if (!order) {
        return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          id: order.orderId,
          status: order.status,
          purchase_units: [
            {
              reference_id: order.referenceId,
              custom_id: order.referenceId,
              amount: {
                currency_code: order.currencyCode,
                value: order.amountValue,
              },
              payments: order.captureId
                ? {
                    captures: [
                      {
                        id: order.captureId,
                        status: order.status,
                        amount: {
                          currency_code: order.currencyCode,
                          value: order.amountValue,
                        },
                      },
                    ],
                  }
                : undefined,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // PayPal Webhook signature verification API
    if (url.endsWith('/v1/notifications/verify-webhook-signature') && method === 'POST') {
      const reqBody = JSON.parse(String(init?.body || '{}')) as {
        transmission_sig?: string;
        webhook_id?: string;
      };
      const valid = reqBody.transmission_sig === 'valid_paypal_sig_2026' && Boolean(reqBody.webhook_id);
      return new Response(
        JSON.stringify({ verification_status: valid ? 'SUCCESS' : 'FAILURE' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // PayPal capture refund API
    if (url.includes('/v2/payments/captures/') && url.endsWith('/refund') && method === 'POST') {
      const captureId = decodeURIComponent(
        url.split('/v2/payments/captures/')[1].replace('/refund', '')
      );
      const order = Object.values(directMock.paypalOrders).find((o) => o.captureId === captureId);
      if (!order) {
        return new Response(JSON.stringify({ message: 'Capture not found' }), { status: 404 });
      }
      order.refunded = true;
      return new Response(
        JSON.stringify({
          id: `PP-REF-${captureId}`,
          status: 'COMPLETED',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ message: 'Unhandled mock URL' }), { status: 500 });
  };

  const capturedVerificationCodes: Record<string, string> = {};
  const authService = new NexusAuthService(adapter, {
    sessionSecret: 'nexus-saas-auth-test-secret-minimum-32-chars',
    allowPreviewCodes: false,
    emailHooks: {
      sendVerificationEmail: async ({ to, code }) => {
        capturedVerificationCodes[to.toLowerCase()] = code;
        return { delivered: true, channel: 'resend', detail: 'Mock Resend' };
      },
    },
  });

  const waveConfigured = options?.waveConfigured !== false;
  const effectiveEnv: PaymentEnvConfig = options?.paymentEnv
    ? options.paymentEnv
    : waveConfigured
      ? {
          WAVE_API_KEY: apiKey,
          WAVE_WEBHOOK_SECRET: webhookSecret,
          APP_URL: 'https://nexus-gateway.test',
        }
      : {};
  const saasService = new NexusSaasService(adapter, {
    waveEnv: effectiveEnv,
    paymentEnv: effectiveEnv,
    fetchFn,
    nowFn: () => currentNowMs,
  });

  const signWebhook = async (payload: unknown) => {
    const rawBody = JSON.stringify(payload);
    const ts = String(Math.floor(currentNowMs / 1000));
    const header = await signWavePayload(rawBody, ts, webhookSecret);
    return { rawBody, header };
  };

  return {
    adapter,
    authService,
    capturedVerificationCodes,
    saasService,
    monetizationService: new NexusMonetizationService(adapter, saasService, {
      paymentEnv: effectiveEnv,
      fetchFn,
    }),
    waveMock,
    directMock,
    webhookSecret,
    signWebhook,
    setNowMs: (ms: number) => {
      currentNowMs = ms;
    },
    advanceDays: (days: number) => {
      currentNowMs += days * 86_400_000;
    },
    cleanup: () => {
      adapter.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function registerVerifiedUser(
  authService: NexusAuthService,
  capturedVerificationCodes: Record<string, string>,
  input: { fullName: string; email: string; organization?: string; password: string }
) {
  const reg = await authService.registerUser(
    {
      ...input,
      confirmPassword: input.password,
    },
    { ipHint: '10.1.0.1' }
  );
  if (!reg.ok) {
    assert.fail(reg.error);
  }

  const ver = await authService.verifyEmail(
    { email: input.email, code: capturedVerificationCodes[input.email.toLowerCase()] },
    { ipHint: '10.1.0.1', userAgent: 'Chrome Test' }
  );
  if (!ver.ok) {
    assert.fail(ver.error);
  }
  return ver.user;
}

test('SaaS Billing Scenarios 1-13: Full multi-tenant Wave lifecycle, quota, anti-tamper, admin, and expiration', async () => {
  const h = createSaasHarness({ waveConfigured: true });
  try {
    // 1. Inscription d'un nouveau client (Client A) et d'un admin + Client B
    const adminUser = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Adama Watt',
      email: 'admin@nexus-gateway.test',
      organization: 'NEXUS',
      password: 'Password2026!',
    });
    const claim = await h.authService.claimAdminRole(adminUser.id);
    assert.equal(claim.ok, true);

    const clientA = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Client Alpha',
      email: 'alpha@enterprise.sn',
      organization: 'Dakar Fintech',
      password: 'Password2026!',
    });
    assert.equal(clientA.role, 'client');

    const clientB = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Client Beta',
      email: 'beta@enterprise.ci',
      organization: 'Abidjan Ops',
      password: 'Password2026!',
    });

    // 2. Connexion d'un client existant
    const loginA = await h.authService.authenticateUser(
      { email: 'alpha@enterprise.sn', password: 'Password2026!' },
      { ipHint: '10.1.0.2', userAgent: 'Mobile Safari' }
    );
    assert.equal(loginA.ok, true);

    // 6. Blocage de création d'agent sans abonnement actif
    const noSubAgent = await h.saasService.createClientAgent(clientA.id, {
      name: 'Blocked No Sub Agent',
      description: 'Should be blocked until client subscribes to STARTER or PRO',
      category: 'Finance',
    });
    assert.equal(noSubAgent.ok, false);
    if (!noSubAgent.ok) {
      assert.equal(noSubAgent.status, 403);
      assert.equal(noSubAgent.code, 'SUBSCRIPTION_REQUIRED');
    }

    // 3. Choix du plan STARTER (5 000 FCFA/mois, 0 agent gratuit inclus)
    const starterOrder = await h.saasService.createCheckoutOrder(clientA.id, {
      kind: 'subscription',
      planCode: 'STARTER',
    });
    assert.equal(starterOrder.ok, true);
    if (!starterOrder.ok) return;
    assert.equal(starterOrder.payment.amountFcfa, 5000);
    assert.equal(starterOrder.payment.currency, 'XOF');
    assert.equal(starterOrder.payment.status, 'pending');
    assert.ok(starterOrder.payment.providerSessionId);

    // Avant confirmation Wave, l'abonnement ne doit pas être actif
    const preConfirmOverview = await h.saasService.getBillingOverview(clientA.id);
    assert.equal(preConfirmOverview.subscription?.status, 'pending');
    assert.equal(preConfirmOverview.totalAllowedAgents, 0);

    // 9a. Rejet d'un faux webhook / mauvaise signature HMAC
    const forgedRes = await h.saasService.handleWaveWebhook(
      JSON.stringify({
        id: 'evt_forged_1',
        type: 'checkout.session.completed',
        data: {
          id: starterOrder.payment.providerSessionId,
          amount: '5000',
          currency: 'XOF',
          payment_status: 'succeeded',
        },
      }),
      't=999999,v1=deadbeefdeadbeef'
    );
    assert.equal(forgedRes.ok, false);
    if (!forgedRes.ok) assert.equal(forgedRes.status, 401);

    // 9b. Rejet d'un webhook signé mais avec montant falsifié (ex. 100 FCFA au lieu de 5 000 FCFA)
    const tamperedOrder = await h.saasService.createCheckoutOrder(clientB.id, {
      kind: 'subscription',
      planCode: 'STARTER',
    });
    assert.equal(tamperedOrder.ok, true);
    if (!tamperedOrder.ok) return;

    const tamperedWebhook = await h.signWebhook({
      id: 'evt_tampered_amount',
      type: 'checkout.session.completed',
      data: {
        id: tamperedOrder.payment.providerSessionId,
        client_reference: tamperedOrder.payment.orderReference,
        amount: '100',
        currency: 'XOF',
        payment_status: 'succeeded',
      },
    });
    const tamperedRes = await h.saasService.handleWaveWebhook(
      tamperedWebhook.rawBody,
      tamperedWebhook.header
    );
    assert.equal(tamperedRes.ok, false);
    if (!tamperedRes.ok) {
      assert.equal(tamperedRes.status, 400);
      assert.equal(tamperedRes.code, 'PAYMENT_TAMPER_DETECTED');
    }

    // Confirmation officielle webhook Wave pour Client A STARTER
    const starterWebhook = await h.signWebhook({
      id: 'evt_starter_ok_1',
      type: 'checkout.session.completed',
      data: {
        id: starterOrder.payment.providerSessionId,
        client_reference: starterOrder.payment.orderReference,
        amount: '5000',
        currency: 'XOF',
        checkout_status: 'complete',
        payment_status: 'succeeded',
      },
    });
    const starterWebhookRes = await h.saasService.handleWaveWebhook(
      starterWebhook.rawBody,
      starterWebhook.header
    );
    assert.equal(starterWebhookRes.ok, true);
    if (starterWebhookRes.ok) assert.equal(starterWebhookRes.status, 'succeeded');

    // 9c. Idempotence : rejouer le même provider_event_id ne double ni revenu ni quota
    const replayRes = await h.saasService.handleWaveWebhook(
      starterWebhook.rawBody,
      starterWebhook.header
    );
    assert.equal(replayRes.ok, true);
    if (replayRes.ok) assert.equal(replayRes.duplicate, true);

    // Sous STARTER (0 agent gratuit), créer un agent exige paiement (+2 000 FCFA)
    const starterQuotaHit = await h.saasService.createClientAgent(clientA.id, {
      name: 'Starter Agent 1',
      description: 'Checking quota limit under STARTER plan before upgrade',
      category: 'Finance',
    });
    assert.equal(starterQuotaHit.ok, false);
    if (!starterQuotaHit.ok) {
      assert.equal(starterQuotaHit.status, 402);
      assert.equal(starterQuotaHit.code, 'AGENT_LIMIT_REACHED');
    }

    // 4 & 10. Choix / Upgrade vers plan PRO (10 000 FCFA/mois, 1 agent inclus) confirmé via Wave GET verify
    const proUpgradeOrder = await h.saasService.createCheckoutOrder(clientA.id, {
      kind: 'upgrade',
      planCode: 'PRO',
    });
    assert.equal(proUpgradeOrder.ok, true);
    if (!proUpgradeOrder.ok) return;
    assert.equal(proUpgradeOrder.payment.amountFcfa, 10000);

    // Marquer la session comme payée côté serveur Wave API puis appeler verifyPaymentWithWave
    const proSessId = proUpgradeOrder.payment.providerSessionId!;
    h.waveMock.sessions[proSessId].checkout_status = 'complete';
    h.waveMock.sessions[proSessId].payment_status = 'succeeded';

    const verifyPro = await h.saasService.verifyPaymentWithWave(clientA.id, proUpgradeOrder.payment.id);
    assert.equal(verifyPro.ok, true);
    if (!verifyPro.ok) return;
    assert.equal(verifyPro.payment.status, 'succeeded');

    // 7. Création d'un 1er agent gratuit sous PRO (total mensuel reste 10 000 FCFA, jamais double facturation)
    const freeAgentRes = await h.saasService.createClientAgent(clientA.id, {
      name: 'Treasury Guard PRO',
      description: 'Monitors invoice disbursements and treasury wire policies',
      category: 'Finance',
    });
    assert.equal(freeAgentRes.ok, true);
    if (!freeAgentRes.ok) return;
    assert.equal(freeAgentRes.agent.status, 'active');
    assert.equal(freeAgentRes.agent.isIncludedInPlan, true);
    assert.equal(freeAgentRes.agent.billingState, 'included');

    const afterFirstProAgent = await h.saasService.getBillingOverview(clientA.id);
    assert.equal(afterFirstProAgent.currentMonthlyFcfa, 10000);
    assert.equal(afterFirstProAgent.activeAgentsCount, 1);
    assert.equal(afterFirstProAgent.totalAllowedAgents, 1);

    // 8. Ajout d'un agent supplémentaire payant (+2 000 FCFA) -> pending_payment jusqu'à confirmation Wave
    const quota2 = await h.saasService.createClientAgent(clientA.id, {
      name: 'Extra Agent Beta',
      description: 'Second agent exceeding PRO included slot',
      category: 'Operations',
    });
    assert.equal(quota2.ok, false);
    if (!quota2.ok) assert.equal(quota2.code, 'AGENT_LIMIT_REACHED');

    const extraOrder = await h.saasService.createCheckoutOrder(clientA.id, {
      kind: 'extra_agent',
      extraAgentsCount: 1,
      agentDraft: {
        name: 'Extra Compliance Bot',
        description: 'Audits supplier KYC records and flags high-risk entries',
        category: 'Security & Compliance',
        rules: { override: 'require_approval', note: 'Strict audit mode' },
      },
    });
    assert.equal(extraOrder.ok, true);
    if (!extraOrder.ok) return;
    assert.equal(extraOrder.payment.amountFcfa, 2000);
    assert.ok(extraOrder.payment.targetAgentId);

    // Tant que non payé, l'agent supplémentaire est pending_payment (non actif!)
    const beforeExtraPaid = await h.saasService.getBillingOverview(clientA.id);
    const pendingAgent = beforeExtraPaid.agents.find((a) => a.id === extraOrder.payment.targetAgentId);
    assert.equal(pendingAgent?.status, 'pending_payment');
    assert.equal(beforeExtraPaid.activeAgentsCount, 1);

    // Confirmation webhook Wave pour l'agent supplémentaire -> actif + nouveau total 12 000 FCFA/mois
    const extraWebhook = await h.signWebhook({
      id: 'evt_extra_agent_1',
      type: 'checkout.session.completed',
      data: {
        id: extraOrder.payment.providerSessionId,
        client_reference: extraOrder.payment.orderReference,
        amount: '2000',
        currency: 'XOF',
        checkout_status: 'complete',
        payment_status: 'succeeded',
      },
    });
    const extraWebhookRes = await h.saasService.handleWaveWebhook(
      extraWebhook.rawBody,
      extraWebhook.header
    );
    assert.equal(extraWebhookRes.ok, true);

    const afterExtraPaid = await h.saasService.getBillingOverview(clientA.id);
    assert.equal(afterExtraPaid.activeAgentsCount, 2);
    assert.equal(afterExtraPaid.totalAllowedAgents, 2);
    assert.equal(afterExtraPaid.currentMonthlyFcfa, 12000);
    const activeExtra = afterExtraPaid.agents.find((a) => a.id === extraOrder.payment.targetAgentId);
    assert.equal(activeExtra?.status, 'active');
    assert.equal(activeExtra?.billingState, 'paid_extra');

    // 11. Isolation multi-tenant : Client B ne peut pas lire/modifier/supprimer les agents ou factures de Client A
    const crossUpdate = await h.saasService.updateClientAgent(clientB.id, freeAgentRes.agent.id, {
      name: 'Hijacked',
    });
    assert.equal(crossUpdate.ok, false);
    if (!crossUpdate.ok) assert.equal(crossUpdate.status, 403);

    const crossDelete = await h.saasService.deleteClientAgent(clientB.id, freeAgentRes.agent.id);
    assert.equal(crossDelete.ok, false);
    if (!crossDelete.ok) assert.equal(crossDelete.status, 403);

    const crossInvoice = await h.saasService.getInvoiceForUser(clientB.id, proUpgradeOrder.invoice.id);
    assert.equal(crossInvoice.ok, false);
    if (!crossInvoice.ok) assert.equal(crossInvoice.status, 403);

    // 12. Admin Dashboard : non-admin bloqué (403), revenus calculés uniquement sur paiements confirmés (5000 + 10000 + 2000 = 17000)
    const nonAdminDenied = await h.saasService.getAdminSaasOverview(clientA.id);
    assert.equal(nonAdminDenied.ok, false);
    if (!nonAdminDenied.ok) assert.equal(nonAdminDenied.status, 403);

    const adminOverview = await h.saasService.getAdminSaasOverview(adminUser.id);
    assert.equal(adminOverview.ok, true);
    if (!adminOverview.ok) return;
    assert.equal(adminOverview.overview.metrics.totalClients, 2);
    assert.equal(adminOverview.overview.metrics.confirmedPaymentsCount, 3);
    assert.equal(adminOverview.overview.metrics.confirmedRevenueFcfa, 17000);
    assert.equal(adminOverview.overview.metrics.failedPaymentsCount, 1);

    const adminInspect = await h.saasService.getAdminClientDetails(adminUser.id, clientA.id);
    assert.equal(adminInspect.ok, true);
    if (adminInspect.ok) {
      assert.equal(adminInspect.details.agents.length, 2);
      assert.equal(adminInspect.details.invoices.length, 3);
    }

    // 13. Expiration de l'abonnement : suspend les agents payants SANS perdre ni agents ni journaux, puis réactivation au renouvellement
    h.advanceDays(35);
    const expiredOverview = await h.saasService.getBillingOverview(clientA.id);
    assert.equal(expiredOverview.subscription?.status, 'expired');
    assert.equal(expiredOverview.activeAgentsCount, 0);
    assert.equal(expiredOverview.suspendedAgentsCount, 2);
    assert.ok(expiredOverview.agents.every((a) => a.billingState === 'suspended_unpaid'));

    // Création d'un nouvel agent bloquée tant que l'abonnement est expiré
    const expiredCreate = await h.saasService.createClientAgent(clientA.id, {
      name: 'Expired Sub Agent',
      description: 'Should fail cleanly with SUBSCRIPTION_EXPIRED',
      category: 'Analytics',
    });
    assert.equal(expiredCreate.ok, false);
    if (!expiredCreate.ok) {
      assert.equal(expiredCreate.status, 403);
      assert.equal(expiredCreate.code, 'SUBSCRIPTION_EXPIRED');
    }

    // Renouvellement conserve les 2 agents (10 000 PRO + 2 000 extra = 12 000 FCFA) et réactive tout à la confirmation
    const renewOrder = await h.saasService.createCheckoutOrder(clientA.id, {
      kind: 'renewal',
      planCode: 'PRO',
    });
    assert.equal(renewOrder.ok, true);
    if (!renewOrder.ok) return;
    assert.equal(renewOrder.payment.amountFcfa, 12000);

    const renewWebhook = await h.signWebhook({
      id: 'evt_renew_ok_1',
      type: 'checkout.session.completed',
      data: {
        id: renewOrder.payment.providerSessionId,
        client_reference: renewOrder.payment.orderReference,
        amount: '12000',
        currency: 'XOF',
        checkout_status: 'complete',
        payment_status: 'succeeded',
      },
    });
    const renewConfirm = await h.saasService.handleWaveWebhook(
      renewWebhook.rawBody,
      renewWebhook.header
    );
    assert.equal(renewConfirm.ok, true);

    const reactivatedOverview = await h.saasService.getBillingOverview(clientA.id);
    assert.equal(reactivatedOverview.subscription?.status, 'active');
    assert.equal(reactivatedOverview.activeAgentsCount, 2);
    assert.equal(reactivatedOverview.suspendedAgentsCount, 0);
  } finally {
    h.cleanup();
  }
});

test('Strict Disabled-Until-Configured Guard & Invalid Method Rejection: unconfigured Wave/Orange Money/PayPal return 503', async () => {
  const h = createSaasHarness({ waveConfigured: false, paymentEnv: {} });
  try {
    const client = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Unconfigured Provider Client',
      email: 'pending@enterprise.ml',
      password: 'Password2026!',
    });

    for (const method of ['wave', 'orange_money', 'paypal'] as const) {
      const orderRes = await h.saasService.createCheckoutOrder(client.id, {
        kind: 'subscription',
        planCode: 'PRO',
        paymentMethod: method,
      });
      assert.equal(orderRes.ok, false);
      if (!orderRes.ok) {
        assert.equal(orderRes.status, 503);
        assert.equal(orderRes.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');
      }
    }

    // Unsupported/removed payment methods must be rejected with 400 INVALID_PAYMENT_METHOD
    for (const badMethod of ['visa', 'mastercard', 'free_money', 'wizall'] as const) {
      const badRes = await h.saasService.createCheckoutOrder(client.id, {
        kind: 'subscription',
        planCode: 'PRO',
        paymentMethod: badMethod as unknown as 'wave',
      });
      assert.equal(badRes.ok, false);
      if (!badRes.ok) {
        assert.equal(badRes.status, 400);
        assert.equal(badRes.code, 'INVALID_PAYMENT_METHOD');
      }
    }

    const overview = await h.saasService.getBillingOverview(client.id);
    assert.equal(overview.subscription, null);
    assert.equal(overview.payments.length, 0);
    assert.equal(overview.waveReadiness.configured, false);
    assert.equal(overview.multiProviderReadiness.anyConfigured, false);
    assert.equal(overview.multiProviderReadiness.methods.length, 3);
    assert.ok(overview.multiProviderReadiness.methods.every((m) => !m.enabled));
  } finally {
    h.cleanup();
  }
});

test('Direct Official Providers: Orange Money SN WebPay, PayPal REST v2 + Admin Refund + Masked Admin Payout + Audit Log', async () => {
  const syntheticPayoutPhone = '770000123';
  const h = createSaasHarness({
    paymentEnv: {
      APP_URL: 'https://nexus-gateway.test',
      MERCHANT_PAYOUT_PHONE: syntheticPayoutPhone,
      ORANGE_MONEY_CLIENT_ID: 'om_client_id_test',
      ORANGE_MONEY_CLIENT_SECRET: 'om_client_secret_test',
      ORANGE_MONEY_MERCHANT_KEY: 'om_merchant_key_test',
      ORANGE_MONEY_ENV: 'sn',
      PAYPAL_CLIENT_ID: 'pp_client_id_test',
      PAYPAL_CLIENT_SECRET: 'pp_client_secret_test',
      PAYPAL_WEBHOOK_ID: 'WH-NEXUS-2026',
      PAYPAL_ENV: 'sandbox',
      PAYPAL_CURRENCY: 'XOF',
    },
  });

  try {
    const adminUser = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Adama Watt',
      email: 'admin@nexus-sa.sn',
      password: 'Password2026!',
    });
    const claim = await h.authService.claimAdminRole(adminUser.id);
    assert.equal(claim.ok, true);

    const clientOm = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Awa Diop',
      email: 'awa@dakar.sn',
      password: 'Password2026!',
    });
    const clientPaypal = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Moussa Ndiaye',
      email: 'moussa@thies.sn',
      password: 'Password2026!',
    });

    // 1. Orange Money Senegal Web Payment v1: checkout -> notif_token check -> /transactionstatus SUCCESS
    const omOrder = await h.saasService.createCheckoutOrder(clientOm.id, {
      kind: 'subscription',
      planCode: 'STARTER',
      paymentMethod: 'orange_money',
    });
    assert.equal(omOrder.ok, true);
    if (!omOrder.ok) return;
    assert.equal(omOrder.provider, 'orange_money');
    assert.equal(omOrder.payment.paymentMethod, 'orange_money');

    const payToken = omOrder.payment.providerSessionId!;
    const omMockOrder = h.directMock.orangeMoneyOrders[payToken];
    assert.ok(omMockOrder);

    // Forged notif_token -> 401
    const forgedOm = await h.saasService.handleProviderWebhook(
      'orange_money',
      JSON.stringify({
        status: 'SUCCESS',
        notif_token: 'wrong_notif_token',
        order_id: omOrder.payment.orderReference,
      }),
      { 'content-type': 'application/json' }
    );
    assert.equal(forgedOm.ok, false);
    if (!forgedOm.ok) assert.equal(forgedOm.status, 401);

    // Confirm server-side status in Orange Money API then deliver authentic notif_token
    omMockOrder.status = 'SUCCESS';
    omMockOrder.txnid = 'OM-TXN-2026-001';
    const validOmPayload = JSON.stringify({
      status: 'SUCCESS',
      notif_token: omMockOrder.notifToken,
      order_id: omOrder.payment.orderReference,
      txnid: 'OM-TXN-2026-001',
    });
    const validOm = await h.saasService.handleProviderWebhook(
      'orange_money',
      validOmPayload,
      { 'content-type': 'application/json' }
    );
    assert.equal(validOm.ok, true);
    if (validOm.ok) assert.equal(validOm.status, 'succeeded');

    // Replay same Orange Money webhook -> idempotent duplicate
    const replayOm = await h.saasService.handleProviderWebhook(
      'orange_money',
      validOmPayload,
      { 'content-type': 'application/json' }
    );
    assert.equal(replayOm.ok, true);
    if (replayOm.ok) assert.equal(replayOm.duplicate, true);

    const omOverview = await h.saasService.getBillingOverview(clientOm.id);
    assert.equal(omOverview.subscription?.status, 'active');
    assert.equal(omOverview.subscription?.planCode, 'STARTER');
    // Client overview MUST NOT leak MERCHANT_PAYOUT_PHONE or adminPayoutSummary
    assert.equal('adminPayoutSummary' in omOverview, false);
    assert.equal(JSON.stringify(omOverview).includes(syntheticPayoutPhone), false);

    // 2. PayPal REST Orders v2: checkout (XOF env safely resolves to EUR) -> invalid webhook rejected (401) -> approved triggers server /capture
    const ppOrder = await h.saasService.createCheckoutOrder(clientPaypal.id, {
      kind: 'subscription',
      planCode: 'PRO',
      paymentMethod: 'paypal',
    });
    assert.equal(ppOrder.ok, true);
    if (!ppOrder.ok) return;
    assert.equal(ppOrder.provider, 'paypal');
    assert.equal(ppOrder.payment.paymentMethod, 'paypal');
    assert.equal(ppOrder.payment.amountFcfa, 10000);
    assert.equal(ppOrder.payment.providerCurrency, 'EUR');
    assert.equal(ppOrder.payment.providerAmount, 15.24);

    // Client-requested USD PayPal checkout for STARTER (5 000 FCFA -> 8.33 USD) verified via API
    const ppUsdOrder = await h.saasService.createCheckoutOrder(clientPaypal.id, {
      kind: 'subscription',
      planCode: 'STARTER',
      paymentMethod: 'paypal',
      paypalCurrency: 'USD',
    });
    assert.equal(ppUsdOrder.ok, true);
    if (!ppUsdOrder.ok) return;
    assert.equal(ppUsdOrder.payment.amountFcfa, 5000);
    assert.equal(ppUsdOrder.payment.providerCurrency, 'USD');
    assert.equal(ppUsdOrder.payment.providerAmount, 8.33);

    const paypalOrderId = ppOrder.payment.providerSessionId!;
    const ppEventPayload = JSON.stringify({
      id: 'WH-EVT-PP-1',
      event_type: 'CHECKOUT.ORDER.APPROVED',
      resource: {
        id: paypalOrderId,
        purchase_units: [{ reference_id: ppOrder.payment.orderReference }],
      },
    });

    // Forged PayPal webhook -> 401
    const forgedPp = await h.saasService.handleProviderWebhook('paypal', ppEventPayload, {
      'content-type': 'application/json',
      'paypal-auth-algo': 'SHA256withRSA',
      'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1',
      'paypal-transmission-id': 'tx-1',
      'paypal-transmission-sig': 'forged_sig',
      'paypal-transmission-time': '2026-05-01T10:05:00Z',
    });
    assert.equal(forgedPp.ok, false);
    if (!forgedPp.ok) assert.equal(forgedPp.status, 401);

    // Verified PayPal webhook -> server captures order & activates PRO subscription
    const validPp = await h.saasService.handleProviderWebhook('paypal', ppEventPayload, {
      'content-type': 'application/json',
      'paypal-auth-algo': 'SHA256withRSA',
      'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1',
      'paypal-transmission-id': 'tx-1',
      'paypal-transmission-sig': 'valid_paypal_sig_2026',
      'paypal-transmission-time': '2026-05-01T10:05:00Z',
    });
    assert.equal(validPp.ok, true);
    if (validPp.ok) {
      assert.equal(validPp.status, 'succeeded');
      assert.ok(validPp.payment?.providerCaptureId);
    }

    // Create free included PRO agent before refund test
    const agentCreate = await h.saasService.createClientAgent(clientPaypal.id, {
      name: 'PayPal PRO Guard',
      description: 'Agent created under active PayPal PRO subscription',
      category: 'Security & Compliance',
    });
    assert.equal(agentCreate.ok, true);

    // Check Admin overview before refund: 1 STARTER, 1 PRO, masked payout phone only
    const adminBeforeRefund = await h.saasService.getAdminSaasOverview(adminUser.id);
    assert.equal(adminBeforeRefund.ok, true);
    if (!adminBeforeRefund.ok) return;
    assert.equal(adminBeforeRefund.overview.metrics.starterSubscriptions, 1);
    assert.equal(adminBeforeRefund.overview.metrics.proSubscriptions, 1);
    assert.equal(adminBeforeRefund.overview.metrics.confirmedPaymentsCount, 2);
    assert.equal(adminBeforeRefund.overview.metrics.confirmedRevenueFcfa, 15000);
    assert.equal(adminBeforeRefund.overview.adminPayoutSummary.payoutPhoneConfigured, true);
    assert.equal(adminBeforeRefund.overview.adminPayoutSummary.maskedReceivingPhone, '77••••123');
    assert.equal(JSON.stringify(adminBeforeRefund.overview).includes(syntheticPayoutPhone), false);

    // 3. Admin refund on PayPal payment -> suspends subscription & agents without deleting data, writes admin_activity_logs
    const refundRes = await h.saasService.refundPaymentByAdmin(
      adminUser.id,
      ppOrder.payment.id,
      'Test remboursement client PRO'
    );
    assert.equal(refundRes.ok, true);
    if (!refundRes.ok) return;
    assert.equal(refundRes.payment.status, 'refunded');
    assert.ok(refundRes.payment.refundReference);

    const ppOverviewAfterRefund = await h.saasService.getBillingOverview(clientPaypal.id);
    assert.equal(ppOverviewAfterRefund.subscription?.status, 'cancelled');
    assert.equal(ppOverviewAfterRefund.agents.length, 1);
    assert.equal(ppOverviewAfterRefund.agents[0].billingState, 'suspended_unpaid');
    assert.equal(ppOverviewAfterRefund.invoices[0]?.status, 'refunded');

    const adminAfterRefund = await h.saasService.getAdminSaasOverview(adminUser.id);
    assert.equal(adminAfterRefund.ok, true);
    if (!adminAfterRefund.ok) return;
    assert.equal(adminAfterRefund.overview.metrics.refundedPaymentsCount, 1);
    assert.equal(adminAfterRefund.overview.metrics.confirmedPaymentsCount, 1);
    assert.equal(adminAfterRefund.overview.metrics.confirmedRevenueFcfa, 5000);
    assert.equal(adminAfterRefund.overview.metrics.proSubscriptions, 0);
    assert.equal(adminAfterRefund.overview.metrics.starterSubscriptions, 1);
    assert.ok(
      adminAfterRefund.overview.adminActivityLogs.some((l) => l.actionType === 'PAYMENT_REFUND')
    );
  } finally {
    h.cleanup();
  }
});

test('D1/SQLite non-destructive migrations 0001..0010 execute cleanly in order', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-mig-test-'));
  const db = new DatabaseSync(path.join(dir, 'mig.db'));
  try {
    const migDir = path.resolve(process.cwd(), 'migrations');
    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    assert.deepEqual(files, [
      '0001_init.sql',
      '0002_governance_tables.sql',
      '0003_saas_billing_wave.sql',
      '0004_multi_payment_methods.sql',
      '0005_refunds_and_capture.sql',
      '0006_organizations_and_teams.sql',
      '0007_governance_engine_and_policies.sql',
      '0008_integrations_and_api_keys.sql',
      '0009_owner_security_contacts_messaging.sql',
      '0010_monetization_catalog_usage.sql',
      '0011_control_center_notifications_codes.sql',
      '0012_client_profile_security_history.sql',
      '0013_phone_verification_and_agent_keys.sql',
      '0014_user_language_and_locale.sql',
      '0015_moneyflow_global.sql',
    ]);
    for (const f of files) {
      const sql = fs.readFileSync(path.join(migDir, f), 'utf8');
      db.exec(sql);
    }
    const cols = db.prepare(`PRAGMA table_info(payments)`).all() as Array<{ name: string }>;
    const colNames = cols.map((c) => c.name);
    assert.ok(colNames.includes('provider_capture_id'));
    assert.ok(colNames.includes('refund_reference'));
    assert.ok(colNames.includes('refunded_at'));

    const adminLogsTable = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='admin_activity_logs'`)
      .get() as { name?: string } | undefined;
    assert.equal(adminLogsTable?.name, 'admin_activity_logs');

    const vLogsTable = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='verification_delivery_logs'`)
      .get() as { name?: string } | undefined;
    assert.equal(vLogsTable?.name, 'verification_delivery_logs');

    const appSettingsRow = db
      .prepare(`SELECT app_name FROM application_settings WHERE id='GLOBAL'`)
      .get() as { app_name?: string } | undefined;
    assert.equal(appSettingsRow?.app_name, 'NEXUS AI GATEWAY');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PayPal Sandbox Checkout + Capture Lifecycle (no PAYPAL_WEBHOOK_ID): tamper guard, capture D1 persistence, decline, cancel, annual 365d', async () => {
  const secretToken = 'pp_super_secret_never_expose_in_client_or_logs_2026';
  const h = createSaasHarness({
    paymentEnv: {
      APP_URL: 'https://nexus-gateway.test',
      PAYPAL_CLIENT_ID: 'pp_sandbox_client_id_2026',
      PAYPAL_CLIENT_SECRET: secretToken,
      PAYPAL_ENV: 'sandbox',
      PAYPAL_CURRENCY: 'EUR',
    },
  });

  try {
    const client = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Fatou Diallo',
      email: 'fatou@nexus-test.sn',
      password: 'Password2026!',
    });
    const otherClient = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Ibrahima Fall',
      email: 'ibrahima@nexus-test.sn',
      password: 'Password2026!',
    });

    // 1. Create STARTER order (5 000 FCFA -> 7.62 EUR) without PAYPAL_WEBHOOK_ID
    const orderRes = await h.saasService.createCheckoutOrder(client.id, {
      kind: 'subscription',
      planCode: 'STARTER',
      paymentMethod: 'paypal',
      paypalCurrency: 'EUR',
    });
    assert.equal(orderRes.ok, true);
    if (!orderRes.ok) return;
    assert.equal(orderRes.provider, 'paypal');
    assert.equal(orderRes.payment.amountFcfa, 5000);
    assert.equal(orderRes.payment.providerCurrency, 'EUR');
    assert.equal(orderRes.payment.providerAmount, 7.62);
    assert.match(orderRes.payment.checkoutUrl ?? '', /^https:\/\/www\.sandbox\.paypal\.com\//);
    assert.equal(JSON.stringify(orderRes).includes(secretToken), false);

    // 2. Unapproved browser confirmation attempt (order still CREATED) MUST NOT activate subscription
    const unapprovedCapture = await h.saasService.capturePayPalPaymentForUser(client.id, {
      paymentId: orderRes.payment.id,
      providerOrderId: orderRes.payment.providerSessionId ?? undefined,
    });
    assert.equal(unapprovedCapture.ok, true);
    if (!unapprovedCapture.ok) return;
    assert.equal(unapprovedCapture.payment?.status, 'pending');
    assert.match(unapprovedCapture.message ?? '', /approuvé|PayPal/i);

    const beforeOverview = await h.saasService.getBillingOverview(client.id);
    assert.notEqual(beforeOverview.subscription?.status, 'active');

    // 3. Cross-user capture must fail cleanly
    const crossCapture = await h.saasService.capturePayPalPaymentForUser(otherClient.id, {
      paymentId: orderRes.payment.id,
    });
    assert.equal(crossCapture.ok, false);
    if (!crossCapture.ok) assert.equal(crossCapture.status, 404);

    // 4. Approve on PayPal Sandbox -> server captures & records TXN + metadata in D1 -> activates STARTER
    const ppOrderId = orderRes.payment.providerSessionId!;
    h.directMock.paypalOrders[ppOrderId].status = 'APPROVED';
    const captureRes = await h.saasService.capturePayPalPaymentForUser(client.id, {
      orderReference: orderRes.payment.orderReference,
      providerOrderId: ppOrderId,
    });
    assert.equal(captureRes.ok, true);
    if (!captureRes.ok) return;
    assert.equal(captureRes.payment?.status, 'succeeded');
    assert.ok(captureRes.payment?.providerCaptureId);
    assert.ok(captureRes.payment?.paidAt);
    assert.equal(JSON.stringify(captureRes).includes(secretToken), false);

    const afterOverview = await h.saasService.getBillingOverview(client.id);
    assert.equal(afterOverview.subscription?.status, 'active');
    assert.equal(afterOverview.subscription?.planCode, 'STARTER');
    assert.equal(afterOverview.payments[0]?.providerCaptureId, captureRes.payment?.providerCaptureId);

    const storedRow = await h.adapter.get<{
      provider_capture_id: string | null;
      metadata_json: string | null;
      paid_at: string | null;
    }>(
      `SELECT provider_capture_id, metadata_json, paid_at FROM payments WHERE id = ?`,
      [orderRes.payment.id]
    );
    assert.equal(storedRow?.provider_capture_id, captureRes.payment?.providerCaptureId ?? null);
    assert.ok(storedRow?.paid_at);
    const meta = JSON.parse(storedRow?.metadata_json || '{}') as Record<string, unknown>;
    assert.equal(meta.paypalCaptureId, captureRes.payment?.providerCaptureId);
    assert.equal(meta.paidCurrency, 'EUR');
    assert.equal(meta.paidAmount, 7.62);
    assert.equal(meta.planCode, 'STARTER');
    assert.equal(meta.environment, 'sandbox');

    // 5. Refusing to cancel an already completed PayPal payment
    const cancelPaid = await h.saasService.cancelPayPalPaymentForUser(client.id, {
      paymentId: orderRes.payment.id,
    });
    assert.equal(cancelPaid.ok, false);
    if (!cancelPaid.ok) assert.equal(cancelPaid.status, 409);

    // 6. Declined PayPal capture -> marks failed without activating upgrade
    const declineOrder = await h.saasService.createCheckoutOrder(client.id, {
      kind: 'upgrade',
      planCode: 'PRO',
      paymentMethod: 'paypal',
      paypalCurrency: 'USD',
    });
    assert.equal(declineOrder.ok, true);
    if (!declineOrder.ok) return;
    const declineOrderId = declineOrder.payment.providerSessionId!;
    h.directMock.paypalOrders[declineOrderId].status = 'APPROVED';
    h.directMock.paypalOrders[declineOrderId].simulateCaptureDecline = true;

    const declinedCapture = await h.saasService.capturePayPalPaymentForUser(client.id, {
      paymentId: declineOrder.payment.id,
    });
    assert.equal(declinedCapture.ok, true);
    if (!declinedCapture.ok) return;
    assert.equal(declinedCapture.payment?.status, 'failed');
    assert.match(declinedCapture.message ?? '', /refusé|DECLINED/i);

    const stillStarter = await h.saasService.getBillingOverview(client.id);
    assert.equal(stillStarter.subscription?.planCode, 'STARTER');

    // 7. Cancelled checkout -> marks payment failed & removes orphan pending subscription
    const cancelOrder = await h.saasService.createCheckoutOrder(otherClient.id, {
      kind: 'subscription',
      planCode: 'PRO',
      paymentMethod: 'paypal',
    });
    assert.equal(cancelOrder.ok, true);
    if (!cancelOrder.ok) return;
    const cancelRes = await h.saasService.cancelPayPalPaymentForUser(otherClient.id, {
      orderReference: cancelOrder.payment.orderReference,
      providerOrderId: cancelOrder.payment.providerSessionId ?? undefined,
    });
    assert.equal(cancelRes.ok, true);
    if (!cancelRes.ok) return;
    assert.equal(cancelRes.payment?.status, 'failed');
    assert.match(cancelRes.message ?? '', /annulé/i);

    const otherAfterCancel = await h.saasService.getBillingOverview(otherClient.id);
    assert.equal(otherAfterCancel.subscription, null);

    // 8. Annual PRO subscription via PayPal -> 365 days period
    const annualOrder = await h.monetizationService.createCatalogOrAnnualCheckout(otherClient.id, {
      kind: 'annual_subscription',
      planCode: 'PRO',
      paymentMethod: 'paypal',
      paypalCurrency: 'EUR',
    });
    assert.equal(annualOrder.ok, true);
    if (!annualOrder.ok) return;
    assert.equal(annualOrder.amountFcfa, 102000); // 10 000 * 12 * 0.85
    const annualPaymentRow = await h.adapter.get<{ provider_session_id: string | null }>(
      `SELECT provider_session_id FROM payments WHERE id = ?`,
      [annualOrder.paymentId]
    );
    const annualOrderId = annualPaymentRow?.provider_session_id ?? '';
    assert.ok(annualOrderId);
    h.directMock.paypalOrders[annualOrderId].status = 'APPROVED';
    const annualCap = await h.saasService.capturePayPalPaymentForUser(otherClient.id, {
      paymentId: annualOrder.paymentId,
    });
    assert.equal(annualCap.ok, true);
    if (!annualCap.ok) return;
    assert.equal(annualCap.payment?.status, 'succeeded');
    const annualOverview = await h.saasService.getBillingOverview(otherClient.id);
    assert.equal(annualOverview.subscription?.status, 'active');
    assert.equal(annualOverview.subscription?.planCode, 'PRO');
    const periodMs =
      Date.parse(annualOverview.subscription!.currentPeriodEnd ?? '') -
      Date.parse(annualOverview.subscription!.currentPeriodStart ?? '');
    assert.ok(periodMs >= 364 * 86_400_000);
  } finally {
    h.cleanup();
  }
});

test('PayPal Live Production lifecycle: strict Live credentials, reference tamper guard, duplicate capture block, renewal extension, Live webhook, refund', async () => {
  const liveClientId = 'pp_live_client_id_prod_2026';
  const liveSecret = 'pp_live_secret_NEVER_EXPOSE_2026';
  const sandboxSecret = 'pp_sandbox_secret_NEVER_USE_IN_LIVE_2026';
  const h = createSaasHarness({
    paymentEnv: {
      APP_URL: 'https://nexus-gateway.test',
      PAYPAL_CLIENT_ID: 'pp_sandbox_client_id_2026',
      PAYPAL_CLIENT_SECRET: sandboxSecret,
      PAYPAL_LIVE_CLIENT_ID: liveClientId,
      PAYPAL_LIVE_CLIENT_SECRET: liveSecret,
      PAYPAL_LIVE_WEBHOOK_ID: 'WH-LIVE-NEXUS-2026',
      PAYPAL_ENV: 'live',
      PAYPAL_CURRENCY: 'EUR',
    },
  });

  try {
    const admin = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Admin Owner',
      email: 'owner-live@nexus-test.sn',
      password: 'Password2026!',
    });
    await h.adapter.run(`UPDATE users SET role = 'admin' WHERE id = ?`, [admin.id]);
    const buyer = await registerVerifiedUser(h.authService, h.capturedVerificationCodes, {
      fullName: 'Amadou Ndiaye',
      email: 'amadou-live@nexus-test.sn',
      password: 'Password2026!',
    });

    // 1. Create Live STARTER order (EUR) — calls api-m.paypal.com with PAYPAL_LIVE_* ONLY
    const orderRes = await h.saasService.createCheckoutOrder(buyer.id, {
      kind: 'subscription',
      planCode: 'STARTER',
      paymentMethod: 'paypal',
      paypalCurrency: 'EUR',
    });
    assert.equal(orderRes.ok, true);
    if (!orderRes.ok) return;
    assert.equal(orderRes.payment.paymentEnvironment, 'live');
    assert.match(orderRes.payment.checkoutUrl ?? '', /^https:\/\/www\.paypal\.com\//);
    assert.equal(JSON.stringify(orderRes).includes(liveSecret), false);
    assert.equal(JSON.stringify(orderRes).includes(sandboxSecret), false);
    assert.equal(
      h.directMock.paypalCalls.every((c) => c.url.startsWith('https://api-m.paypal.com/')),
      true
    );
    const expectedLiveBasic = `Basic ${Buffer.from(`${liveClientId}:${liveSecret}`).toString('base64')}`;
    assert.equal(
      h.directMock.paypalCalls.some((c) => c.authHeader === expectedLiveBasic),
      true
    );

    // 2. Tampered reference_id MUST be rejected before activation
    const tamperOrder = await h.saasService.createCheckoutOrder(buyer.id, {
      kind: 'subscription',
      planCode: 'PRO',
      paymentMethod: 'paypal',
      paypalCurrency: 'USD',
    });
    assert.equal(tamperOrder.ok, true);
    if (!tamperOrder.ok) return;
    h.directMock.paypalOrders[tamperOrder.payment.providerSessionId!].status = 'APPROVED';
    h.directMock.paypalOrders[tamperOrder.payment.providerSessionId!].referenceId = 'NX-FAKE-REF';
    const tampered = await h.saasService.capturePayPalPaymentForUser(buyer.id, {
      paymentId: tamperOrder.payment.id,
    });
    assert.equal(tampered.ok, false);
    if (!tampered.ok) assert.equal(tampered.code, 'PAYMENT_TAMPER_DETECTED');

    // 3. Approve valid Live order -> capture server-side -> activate STARTER
    const ppOrderId = orderRes.payment.providerSessionId!;
    h.directMock.paypalOrders[ppOrderId].status = 'APPROVED';
    const capRes = await h.saasService.capturePayPalPaymentForUser(buyer.id, {
      paymentId: orderRes.payment.id,
    });
    assert.equal(capRes.ok, true);
    if (!capRes.ok) return;
    assert.equal(capRes.payment.status, 'succeeded');
    assert.equal(capRes.payment.paymentEnvironment, 'live');
    assert.ok(capRes.payment.providerCaptureId);

    const subAfterFirst = (await h.saasService.getBillingOverview(buyer.id)).subscription!;
    assert.equal(subAfterFirst.status, 'active');
    const firstPeriodEndMs = Date.parse(subAfterFirst.currentPeriodEnd!);

    // 4. Duplicate capture replay on a second order MUST be blocked
    const dupOrder = await h.saasService.createCheckoutOrder(buyer.id, {
      kind: 'renewal',
      planCode: 'STARTER',
      paymentMethod: 'paypal',
      paypalCurrency: 'EUR',
    });
    assert.equal(dupOrder.ok, true);
    if (!dupOrder.ok) return;
    const dupPpOrderId = dupOrder.payment.providerSessionId!;
    h.directMock.paypalOrders[dupPpOrderId].status = 'COMPLETED';
    h.directMock.paypalOrders[dupPpOrderId].captureId = capRes.payment.providerCaptureId!;
    h.directMock.paypalOrders[dupPpOrderId].captureStatus = 'COMPLETED';
    const dupAttempt = await h.saasService.capturePayPalPaymentForUser(buyer.id, {
      paymentId: dupOrder.payment.id,
    });
    assert.equal(dupAttempt.ok, false);
    if (!dupAttempt.ok) assert.equal(dupAttempt.code, 'DUPLICATE_CAPTURE_DETECTED');

    // 5. Valid early renewal via Live webhook extends existing future period_end (+30 days)
    const renewOrder = await h.saasService.createCheckoutOrder(buyer.id, {
      kind: 'renewal',
      planCode: 'STARTER',
      paymentMethod: 'paypal',
      paypalCurrency: 'EUR',
    });
    assert.equal(renewOrder.ok, true);
    if (!renewOrder.ok) return;
    const renewPayload = JSON.stringify({
      id: 'EVT-LIVE-RENEW-1',
      event_type: 'PAYMENT.CAPTURE.COMPLETED',
      resource: {
        id: 'CAP-LIVE-RENEW-1',
        status: 'COMPLETED',
        custom_id: renewOrder.payment.orderReference,
        amount: { currency_code: 'EUR', value: renewOrder.payment.providerAmount!.toFixed(2) },
        supplementary_data: {
          related_ids: { order_id: renewOrder.payment.providerSessionId },
        },
      },
    });
    // Cross-env webhook (sandbox route) MUST be rejected for a Live order
    const wrongEnvWh = await h.saasService.handleProviderWebhook(
      'paypal',
      renewPayload,
      {
        'paypal-auth-algo': 'SHA256withRSA',
        'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-SB',
        'paypal-transmission-id': 'tx-wrong',
        'paypal-transmission-sig': 'valid_paypal_sig_2026',
        'paypal-transmission-time': '2026-05-01T12:00:00Z',
      },
      'sandbox'
    );
    assert.equal(wrongEnvWh.ok, false);

    // Valid Live webhook completes renewal & extends period
    const validLiveWh = await h.saasService.handleProviderWebhook(
      'paypal',
      renewPayload,
      {
        'paypal-auth-algo': 'SHA256withRSA',
        'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-LIVE',
        'paypal-transmission-id': 'tx-live-renew',
        'paypal-transmission-sig': 'valid_paypal_sig_2026',
        'paypal-transmission-time': '2026-05-01T12:00:00Z',
      },
      'live'
    );
    assert.equal(validLiveWh.ok, true);
    if (!validLiveWh.ok) return;
    assert.equal(validLiveWh.status, 'succeeded');

    // Replay same webhook event ID -> idempotent duplicate
    const replayLiveWh = await h.saasService.handleProviderWebhook(
      'paypal',
      renewPayload,
      {
        'paypal-auth-algo': 'SHA256withRSA',
        'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-LIVE',
        'paypal-transmission-id': 'tx-live-renew',
        'paypal-transmission-sig': 'valid_paypal_sig_2026',
        'paypal-transmission-time': '2026-05-01T12:00:00Z',
      },
      'live'
    );
    assert.equal(replayLiveWh.ok, true);
    if (replayLiveWh.ok) assert.equal(replayLiveWh.duplicate, true);

    const subAfterRenew = (await h.saasService.getBillingOverview(buyer.id)).subscription!;
    const renewedEndMs = Date.parse(subAfterRenew.currentPeriodEnd!);
    assert.ok(renewedEndMs - firstPeriodEndMs >= 29 * 86_400_000);

    // 6. Admin refund of the Live capture works on api-m.paypal.com
    const refundRes = await h.saasService.refundPaymentByAdmin(
      admin.id,
      orderRes.payment.id,
      'Remboursement test Live mock'
    );
    assert.equal(refundRes.ok, true);
    if (refundRes.ok) {
      assert.equal(refundRes.payment.status, 'refunded');
      assert.ok(refundRes.payment.refundReference);
    }
  } finally {
    h.cleanup();
  }
});
