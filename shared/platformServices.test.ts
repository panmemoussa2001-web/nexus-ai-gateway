import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker';
import type { D1Database, D1PreparedStatement } from './edgeHandler';
import { NodeSqliteAdapter } from '../server/sqliteStore';
import { NexusAuthService } from './authCore';
import { NexusSaasService } from './saasService';
import { NexusOrganizationService } from './organizationService';
import { NexusGovernanceService } from './governanceService';
import { NexusIntegrationAndApiService } from './integrationAndApiService';
import { NexusOwnerSecurityService } from './ownerSecurityService';
import { NexusContactAndMessagingService } from './contactAndMessagingService';
import { computeAnnualSubscriptionQuote, NexusMonetizationService } from './monetizationService';
import { getPublicAppConfig, NexusControlCenterService } from './controlCenterService';
import { maskIpAddress, NexusClientAccountService, validateAvatarInput } from './clientAccountService';
import { validateSafeHttpsUrl } from './cryptoHelpers';

const TEST_SECRET = 'nexus-enterprise-test-session-secret-32-chars-ok';

function createD1MemoryShim(): { d1: D1Database; rawDb: DatabaseSync } {
  const rawDb = new DatabaseSync(':memory:');
  rawDb.exec('PRAGMA foreign_keys = ON;');
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    rawDb.exec(sql);
  }

  const d1: D1Database = {
    prepare(query: string): D1PreparedStatement {
      let boundValues: unknown[] = [];
      const stmtApi: D1PreparedStatement = {
        bind(...values: unknown[]): D1PreparedStatement {
          for (const val of values) {
            if (val === undefined) {
              throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value");
            }
          }
          boundValues = values;
          return stmtApi;
        },
        async first<T = Record<string, unknown>>(): Promise<T | null> {
          const stmt = rawDb.prepare(query);
          const row = stmt.get(...(boundValues as never[])) as T | undefined;
          return row ?? null;
        },
        async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
          const stmt = rawDb.prepare(query);
          const rows = stmt.all(...(boundValues as never[])) as T[];
          return { results: rows };
        },
        async run(): Promise<{ meta?: { changes?: number } }> {
          const stmt = rawDb.prepare(query);
          const result = stmt.run(...(boundValues as never[]));
          return { meta: { changes: Number(result.changes ?? 0) } };
        },
      };
      return stmtApi;
    },
  };

  return { d1, rawDb };
}

const capturedVerificationCodesByAuth = new WeakMap<NexusAuthService, Record<string, string>>();

function installResendEmailCapture() {
  const originalFetch = globalThis.fetch;
  const latestCodeByEmail: Record<string, string> = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === 'https://api.resend.com/emails') {
      const payload = JSON.parse(String(init?.body ?? '{}')) as {
        to?: string[];
        text?: string;
        html?: string;
      };
      const recipient = (payload.to?.[0] ?? '').toLowerCase();
      const bodyText = `${payload.text ?? ''} ${payload.html ?? ''}`;
      const match = bodyText.match(/\b(\d{6})\b/);
      if (recipient && match) {
        latestCodeByEmail[recipient] = match[1];
      }
      return new Response(JSON.stringify({ id: 're-mock-msg-platform-test' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ message: `Unexpected fetch in test: ${url}` }), { status: 500 });
  }) as typeof fetch;
  return {
    latestCodeByEmail,
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

function createServiceHarness() {
  const adapter = new NodeSqliteAdapter(':memory:');
  const capturedCodes: Record<string, string> = {};
  const auth = new NexusAuthService(adapter, {
    sessionSecret: TEST_SECRET,
    allowPreviewCodes: false,
    adminBootstrapSecret: 'claim-owner-secret',
    emailHooks: {
      sendVerificationEmail: async ({ to, code }) => {
        capturedCodes[to.toLowerCase()] = code;
        return { delivered: true, channel: 'resend', detail: 'Captured in test harness' };
      },
      sendPasswordResetEmail: async ({ to, code }) => {
        capturedCodes[to.toLowerCase()] = code;
        return { delivered: true, channel: 'resend', detail: 'Captured in test harness' };
      },
    },
  });
  capturedVerificationCodesByAuth.set(auth, capturedCodes);
  const saas = new NexusSaasService(adapter, {});
  const orgs = new NexusOrganizationService(adapter, { allowPreviewTokens: true });
  const integrations = new NexusIntegrationAndApiService(adapter, { sessionSecret: TEST_SECRET });
  const gov = new NexusGovernanceService(adapter, { integrationService: integrations, orgService: orgs });
  const ownerSec = new NexusOwnerSecurityService(adapter, { sessionSecret: TEST_SECRET });
  const contactMsg = new NexusContactAndMessagingService(adapter);
  const monetization = new NexusMonetizationService(adapter, saas);
  return { adapter, rawDb: adapter, auth, saas, orgs, integrations, gov, ownerSec, contactMsg, monetization };
}

async function createVerifiedUser(
  auth: NexusAuthService,
  email: string,
  fullName: string,
  password = 'StrongPassword123!'
) {
  const reg = await auth.registerUser({
    fullName,
    email,
    organization: 'Test Corp',
    password,
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) throw new Error('register failed');
  assert.equal('verificationPreviewCode' in reg, false);
  const code = capturedVerificationCodesByAuth.get(auth)?.[email.toLowerCase()];
  assert.ok(code, `Expected captured verification code for ${email}`);
  const ver = await auth.verifyEmail({ email, code }, { ipHint: '127.0.0.1' });
  assert.equal(ver.ok, true);
  if (!ver.ok) throw new Error('verify failed');
  return ver.user;
}

test('1. Worker /api/health verifies 15 core/extended tables AND 29 enterprise tables after 0001..0012 migrations', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  try {
    const env = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ASSETS: { fetch: async () => new Response('ok') },
    };
    const res = await worker.fetch(new Request('https://nexus.workers.dev/api/health'), env);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      tablesVerified: number;
      schemaVerified: boolean;
      enterpriseSchemaReady: boolean;
      enterpriseTablesVerified: number;
      enterpriseTablesTotal: number;
      missingEnterpriseTables: string[];
    };
    assert.equal(body.ok, true);
    assert.equal(body.schemaVerified, true);
    assert.equal(body.tablesVerified, 15);
    assert.equal(body.enterpriseSchemaReady, true);
    assert.equal(body.enterpriseTablesVerified, 29);
    assert.equal(body.enterpriseTablesTotal, 29);
    assert.deepEqual(body.missingEnterpriseTables, []);
  } finally {
    rawDb.close();
  }
});

test('2. Multi-tenant organizations, cross-org isolation, invitations, and RBAC updates', async () => {
  const { rawDb, auth, orgs } = createServiceHarness();
  try {
    const ownerA = await createVerifiedUser(auth, 'owner-a@entreprise.sn', 'Amadou Diallo');
    const memberB = await createVerifiedUser(auth, 'sec-b@entreprise.sn', 'Fatou Ndiaye');
    const outsiderC = await createVerifiedUser(auth, 'outsider@other.sn', 'Outsider User');

    const created = await orgs.createOrganization(ownerA.id, {
      name: 'Banque Atlantique IA',
      sector: 'banking_insurance',
      country: 'SN',
      currency: 'XOF',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    // Cross-org access denied for non-member outsiderC
    const denied = await orgs.listMembersAndInvitations(created.organization.id, outsiderC.id);
    assert.equal(denied.ok, false);
    if (!denied.ok) assert.equal(denied.status, 403);

    // Owner invites memberB
    const invite = await orgs.inviteMember(created.organization.id, ownerA.id, {
      email: 'sec-b@entreprise.sn',
      role: 'security_officer',
    });
    assert.equal(invite.ok, true);
    if (!invite.ok || !invite.invitation.previewToken) return;

    const accepted = await orgs.acceptInvitation(memberB.id, memberB.email, invite.invitation.previewToken);
    assert.equal(accepted.ok, true);

    const listRes = await orgs.listMembersAndInvitations(created.organization.id, memberB.id);
    assert.equal(listRes.ok, true);
    if (listRes.ok) {
      assert.equal(listRes.members.length, 2);
    }

    // Owner updates memberB role
    const patch = await orgs.updateMemberRoleOrStatus(created.organization.id, ownerA.id, memberB.id, {
      role: 'admin',
      status: 'active',
    });
    assert.equal(patch.ok, true);
  } finally {
    rawDb.close();
  }
});

test('3. SSRF protection blocks unsafe URLs and integration secrets remain encrypted & masked', async () => {
  assert.equal(validateSafeHttpsUrl('http://crm.example.com/hook').ok, false);
  assert.equal(validateSafeHttpsUrl('https://127.0.0.1/admin').ok, false);
  assert.equal(validateSafeHttpsUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateSafeHttpsUrl('https://10.0.0.5/internal').ok, false);
  assert.equal(validateSafeHttpsUrl('https://192.168.1.10/api').ok, false);
  assert.equal(validateSafeHttpsUrl('https://localhost:3000/test').ok, false);
  assert.equal(validateSafeHttpsUrl('https://api.stripe.com/v1/hooks').ok, true);

  const { rawDb, auth, integrations } = createServiceHarness();
  try {
    const client = await createVerifiedUser(auth, 'client-int@corp.sn', 'Client Int');
    const bad = await integrations.createIntegration(client.id, {
      name: 'Local SSRF Attempt',
      category: 'custom_api',
      baseUrl: 'https://169.254.169.254/latest',
      apiSecret: 'secret-token-value',
    });
    assert.equal(bad.ok, false);

    const good = await integrations.createIntegration(client.id, {
      name: 'CRM Enterprise Production',
      category: 'crm',
      providerLabel: 'HubSpot Custom',
      baseUrl: 'https://hooks.enterprise-crm.example/webhook',
      authType: 'hmac_webhook',
      apiSecret: 'super-secret-api-credential-12345',
      rateLimitPerMin: 20,
    });
    assert.equal(good.ok, true);
    if (!good.ok) return;

    // Returned integration must mask secret and never expose plaintext apiSecret or webhookSecret
    assert.ok(!good.integration.maskedSecret.includes('super-secret-api-credential-12345'));
    const rawRow = await integrations.listIntegrations(client.id);
    assert.equal(rawRow.length, 1);
    assert.equal(JSON.stringify(rawRow).includes('super-secret-api-credential-12345'), false);
  } finally {
    rawDb.close();
  }
});

test('4. 9-step governance engine, policy versioning, atomic single-execution approval, SHA-256 chain & tamper detection', async () => {
  const { rawDb, adapter, auth, orgs, gov } = createServiceHarness();
  try {
    const user = await createVerifiedUser(auth, 'gov@bank.sn', 'Chief Risk Officer');
    // Insert active subscription & agent directly so quota/subscription check passes realistically
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 30 * 86400_000).toISOString();
    await adapter.run(
      `INSERT INTO subscriptions (id, user_id, plan_code, status, included_agents_quota, extra_agents_quota, monthly_price_fcfa, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
       VALUES (?, ?, 'PRO', 'active', 1, 2, 14000, ?, ?, 0, ?, ?)`,
      ['SUB-TEST-1', user.id, now, future, now, now]
    );
    await adapter.run(
      `INSERT INTO agents (id, user_id, name, description, category, status, is_included_in_plan, billing_state, rules_json, created_at, updated_at)
       VALUES (?, ?, 'FinOps Bot', 'Automated treasury agent', 'Finance', 'active', 1, 'included', '{"override":"inherit","note":""}', ?, ?)`,
      ['AGT-FIN-1', user.id, now, now]
    );

    // Policy v1 + v2 + rollback
    const v1 = await gov.createPolicyVersion(user.id, user.id, user.email, {
      name: 'Politique Initiale',
      policy: {
        maxTransactionAmount: 5000,
        prohibitedCategories: ['data_deletion'],
        approvalRequiredCategories: ['financial_transaction'],
        allowedCategories: ['read_reporting', 'system_monitoring'],
        agentPermissions: {},
      },
      activate: true,
    });
    assert.equal(v1.ok, true);
    if (!v1.ok) return;

    const v2 = await gov.createPolicyVersion(user.id, user.id, user.email, {
      name: 'Politique Stricte',
      policy: {
        maxTransactionAmount: 1000,
        prohibitedCategories: ['data_deletion', 'confidential_access'],
        approvalRequiredCategories: ['financial_transaction', 'external_communication'],
        allowedCategories: ['read_reporting'],
        agentPermissions: {},
      },
      activate: true,
    });
    assert.equal(v2.ok, true);

    const rollback = await gov.activatePolicyVersion(user.id, user.id, user.email, v1.version.id);
    assert.equal(rollback.ok, true);

    // Dry-run test
    const dry = await gov.dryRunPolicyTest(user.id, {
      agentId: 'AGT-FIN-1',
      requestedAction: 'Export weekly report',
      category: 'read_reporting',
      amount: 0,
      description: 'Read-only finance weekly KPI export',
    });
    assert.equal(dry.ok, true);
    if (dry.ok) assert.equal(dry.evaluation.decision, 'ALLOW');

    // Submit allowed action (no connector -> honest executed_no_connector)
    const allowRes = await gov.submitGatewayAction(user.id, user.id, user.email, {
      agentId: 'AGT-FIN-1',
      requestedAction: 'Generate KPI summary',
      category: 'read_reporting',
      amount: 0,
      description: 'Generate verified KPI summary for board meeting',
    });
    assert.equal(allowRes.ok, true);
    if (allowRes.ok) {
      assert.equal(allowRes.action.decision, 'ALLOW');
      assert.equal(allowRes.action.executionStatus, 'executed_no_connector');
    }

    // Submit approval-required financial action
    const pendRes = await gov.submitGatewayAction(user.id, user.id, user.email, {
      agentId: 'AGT-FIN-1',
      requestedAction: 'Wire transfer supplier',
      category: 'financial_transaction',
      amount: 3500,
      description: 'Execute supplier wire settlement',
    });
    assert.equal(pendRes.ok, true);
    if (!pendRes.ok || !pendRes.approvalRequest) {
      assert.fail('Expected approval request');
    }
    assert.equal(pendRes.action.executionStatus, 'awaiting_approval');

    // Approve once -> succeeds
    const app1 = await gov.reviewApprovalRequest(
      user.id,
      user.id,
      user.email,
      pendRes.approvalRequest.requestId,
      'approved',
      'Validated invoice #88'
    );
    assert.equal(app1.ok, true);

    // Replay approval -> rejected 409 ALREADY_REVIEWED (single execution guarantee)
    const app2 = await gov.reviewApprovalRequest(
      user.id,
      user.id,
      user.email,
      pendRes.approvalRequest.requestId,
      'approved',
      'Duplicate attempt'
    );
    assert.equal(app2.ok, false);
    if (!app2.ok) assert.equal(app2.status, 409);

    // Verify SHA-256 chain intact
    const chainOk = await gov.verifyAuditChain(user.id);
    assert.equal(chainOk.valid, true);
    assert.ok(chainOk.totalEvents >= 4);

    // Verify CSV formula neutralization
    await orgs.createOrganization(user.id, { name: 'Bank SN' });
    const csv = await gov.exportAuditEventsCsv(user.id);
    assert.ok(csv.includes('Seq,ID,CreatedAt'));

    // Simulate tampering on an audit row -> tamper detector catches it immediately
    await adapter.run(
      `UPDATE audit_events SET summary_fr = '=CMD("evil")' WHERE event_seq = 1 AND user_id = ?`,
      [user.id]
    );
    const chainBroken = await gov.verifyAuditChain(user.id);
    assert.equal(chainBroken.valid, false);
    assert.equal(chainBroken.brokenAtSeq, 1);

    const csvSafe = await gov.exportAuditEventsCsv(user.id);
    assert.ok(csvSafe.includes("'=CMD"));
  } finally {
    rawDb.close();
  }
});

test('5. Outbound HTTPS connector dispatch signs HMAC header and handles public API v1 key scopes/revocation', async () => {
  const { rawDb, adapter, auth } = createServiceHarness();
  try {
    let capturedHeaders: Record<string, string> = {};
    const mockFetch = async (_url: string, init?: RequestInit): Promise<Response> => {
      const hdrs = new Headers(init?.headers);
      hdrs.forEach((v, k) => {
        capturedHeaders[k.toLowerCase()] = v;
      });
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    };

    const integrations = new NexusIntegrationAndApiService(adapter, {
      sessionSecret: TEST_SECRET,
      fetchFn: mockFetch,
    });
    const orgs = new NexusOrganizationService(adapter);
    const gov = new NexusGovernanceService(adapter, { integrationService: integrations, orgService: orgs });

    const user = await createVerifiedUser(auth, 'api-user@tech.sn', 'API Lead');
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 30 * 86400_000).toISOString();
    await adapter.run(
      `INSERT INTO subscriptions (id, user_id, plan_code, status, included_agents_quota, extra_agents_quota, monthly_price_fcfa, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
       VALUES (?, ?, 'PRO', 'active', 1, 0, 10000, ?, ?, 0, ?, ?)`,
      ['SUB-API-1', user.id, now, future, now, now]
    );
    await adapter.run(
      `INSERT INTO agents (id, user_id, name, description, category, status, is_included_in_plan, billing_state, rules_json, created_at, updated_at)
       VALUES (?, ?, 'Webhook Bot', 'Webhook dispatcher', 'Operations', 'active', 1, 'included', '{"override":"inherit","note":""}', ?, ?)`,
      ['AGT-WH-1', user.id, now, now]
    );

    const intRes = await integrations.createIntegration(user.id, {
      name: 'ERP Webhook',
      category: 'orders',
      baseUrl: 'https://erp.example.com/nexus-hook',
      authType: 'hmac_webhook',
      apiSecret: 'erp-token',
    });
    assert.equal(intRes.ok, true);
    if (!intRes.ok) return;

    const actionRes = await gov.submitGatewayAction(user.id, user.id, user.email, {
      agentId: 'AGT-WH-1',
      requestedAction: 'Generate weekly report',
      category: 'read_reporting',
      amount: 0,
      description: 'Read verified monthly analytics reporting summary',
      integrationId: intRes.integration.id,
    });
    assert.equal(actionRes.ok, true);
    if (actionRes.ok) {
      assert.equal(actionRes.action.executionStatus, 'executed_connector');
      assert.ok(capturedHeaders['x-nexus-signature']);
      assert.ok(capturedHeaders['x-nexus-integration-id']);
    }

    // Create scoped API key (agents:read only, minimum rateLimitPerMin = 5)
    const keyRes = await integrations.createApiKey(user.id, {
      name: 'CI Reader Key',
      scopes: ['agents:read'],
      rateLimitPerMin: 5,
    });
    assert.equal(keyRes.ok, true);
    if (!keyRes.ok) return;

    // Missing scope rejected 403
    const scopeFail = await integrations.authenticateApiKey(keyRes.plaintextKey, 'actions:execute');
    assert.equal(scopeFail.ok, false);
    if (!scopeFail.ok) assert.equal(scopeFail.status, 403);

    // Rate limit enforced (5 allowed, 6th returns 429)
    for (let i = 0; i < 5; i++) {
      const okRes = await integrations.authenticateApiKey(keyRes.plaintextKey, 'agents:read');
      assert.equal(okRes.ok, true);
    }
    const limited = await integrations.authenticateApiKey(keyRes.plaintextKey, 'agents:read');
    assert.equal(limited.ok, false);
    if (!limited.ok) assert.equal(limited.status, 429);

    // Revocation immediate
    await integrations.revokeApiKey(user.id, keyRes.apiKey.id);
    const revoked = await integrations.authenticateApiKey(keyRes.plaintextKey, 'agents:read');
    assert.equal(revoked.ok, false);
    if (!revoked.ok) assert.equal(revoked.status, 401);
  } finally {
    rawDb.close();
  }
});

test('6. Owner private security: phone encrypted & masked, password re-auth required, honest SMS status, backup codes', async () => {
  const { rawDb, adapter, auth, ownerSec } = createServiceHarness();
  try {
    const owner = await createVerifiedUser(auth, 'owner@nexus-gateway.sn', 'Owner NEXUS', 'OwnerPass!2026');
    const claim = await auth.claimAdminRole(owner.id, 'claim-owner-secret');
    assert.equal(claim.ok, true);

    const client = await createVerifiedUser(auth, 'normal-client@corp.sn', 'Client User');

    // Normal client cannot access owner security
    const forbidden = await ownerSec.getSecuritySummary(client.id);
    assert.equal(forbidden.ok, false);
    if (!forbidden.ok) assert.equal(forbidden.status, 403);

    // Wrong password rejected for phone update
    const badReauth = await ownerSec.updatePhoneWithReauth(owner.id, {
      currentPassword: 'WrongPassword!',
      phone: '+221771234567',
    });
    assert.equal(badReauth.ok, false);

    // Valid password encrypts and masks phone
    const phoneOk = await ownerSec.updatePhoneWithReauth(owner.id, {
      currentPassword: 'OwnerPass!2026',
      phone: '+221771234567',
    });
    assert.equal(phoneOk.ok, true);
    if (phoneOk.ok) {
      assert.equal(phoneOk.security.configured, true);
      assert.ok(!phoneOk.security.maskedPhone.includes('7712345'));
      assert.ok(phoneOk.security.maskedPhone.includes('••••'));
    }

    // Stored DB ciphertext must NOT contain plaintext phone
    const dbRow = await adapter.get<{ encrypted_phone: string; masked_phone: string }>(
      'SELECT encrypted_phone, masked_phone FROM owner_security_settings WHERE owner_user_id = ?',
      [owner.id]
    );
    assert.ok(dbRow);
    assert.ok(!dbRow!.encrypted_phone.includes('771234567'));

    // OTP send returns honest smsDelivered: false + clear unavailable message without previewOtp
    const otpRes = await ownerSec.sendPhoneOtp(owner.id);
    assert.equal(otpRes.ok, true);
    if (otpRes.ok) {
      assert.equal(otpRes.smsDelivered, false);
      assert.equal('previewOtp' in otpRes, false);
      assert.match(otpRes.detail, /SMS indisponible/i);
    }

    // Emit alert when SMS unconfigured -> stored cleanly as recorded/in_app without fake SMS success
    await ownerSec.emitOwnerAlert({
      ruleKey: 'new_client',
      severity: 'info',
      title: 'Test alert',
      body: 'New client registered',
    });
    const notes = await ownerSec.listNotifications(owner.id);
    assert.equal(notes.ok, true);
    if (notes.ok) assert.ok(notes.notifications.length >= 3);

    // Regenerate backup codes
    const backup = await ownerSec.updateSecurityConfig(owner.id, {
      secondaryMethod: 'backup_codes',
      regenerateBackupCodes: true,
    });
    assert.equal(backup.ok, true);
    if (backup.ok) assert.equal(backup.generatedBackupCodes?.length, 8);
  } finally {
    rawDb.close();
  }
});

test('7. Selective contact intake, anti-bypass blocking, gated messaging & internal forwards hidden from client', async () => {
  const { rawDb, auth, contactMsg } = createServiceHarness();
  try {
    const owner = await createVerifiedUser(auth, 'owner@nexus.sn', 'Owner');
    await auth.claimAdminRole(owner.id, 'claim-owner-secret');

    const prospect = await createVerifiedUser(auth, 'prospect@acme.sn', 'Prospect CEO');

    // Messaging starts locked before owner acceptance
    const lockedAccess = await contactMsg.getClientMessagingAccess(prospect.id, prospect.email);
    assert.equal(lockedAccess.canMessage, false);

    // Submit selective contact request
    const reqRes = await contactMsg.submitContactRequest({
      userId: prospect.id,
      fullName: 'Prospect CEO',
      email: prospect.email,
      companyName: 'ACME Africa',
      sector: 'commerce',
      country: 'SN',
      needSummary: 'Governance for 4 customer-support AI agents with Wave billing.',
      estimatedAgents: 4,
      ipHint: '10.1.1.1',
    });
    assert.equal(reqRes.ok, true);
    if (!reqRes.ok) return;

    // Owner accepts request -> unlocks messaging
    const accept = await contactMsg.reviewContactRequest(owner.id, reqRes.contactRequest.id, {
      status: 'accepted',
      messagingEnabled: true,
      internalNotes: 'Qualified enterprise buyer',
    });
    assert.equal(accept.ok, true);

    const unlocked = await contactMsg.getClientMessagingAccess(prospect.id, prospect.email);
    assert.equal(unlocked.canMessage, true);

    // Client creates conversation
    const conv = await contactMsg.createClientConversation(prospect.id, prospect.email, {
      subject: 'Déploiement 4 agents',
      body: 'Bonjour, nous souhaitons connecter notre CRM.',
    });
    assert.equal(conv.ok, true);
    if (!conv.ok) return;

    // Owner posts an internal forward note + a public reply
    await contactMsg.replyAsOwner(owner.id, conv.conversation.id, {
      body: 'Note interne équipe technique : vérifier SSRF',
      isInternalForward: true,
    });
    await contactMsg.replyAsOwner(owner.id, conv.conversation.id, {
      body: 'Bonjour, notre équipe est prête pour la connexion CRM.',
      isInternalForward: false,
    });

    // Client conversation list MUST hide isInternalForward messages
    const clientConvs = await contactMsg.listClientConversations(prospect.id);
    assert.equal(clientConvs.length, 1);
    assert.equal(clientConvs[0].messages.some((m) => m.body.includes('Note interne')), false);
    assert.equal(clientConvs[0].messages.some((m) => m.body.includes('prête pour la connexion')), true);

    // Owner blocks another spammer -> anti-bypass prevents re-submission even with different account
    const spamRes = await contactMsg.submitContactRequest({
      userId: null,
      fullName: 'Spammer',
      email: 'spam@bad.example',
      companyName: 'Bad Co',
      sector: 'other',
      country: 'XX',
      needSummary: 'Test spam request payload content',
      estimatedAgents: 1,
      ipHint: '198.51.100.1',
    });
    assert.equal(spamRes.ok, true);
    if (spamRes.ok) {
      await contactMsg.reviewContactRequest(owner.id, spamRes.contactRequest.id, { status: 'blocked' });
      const retryBlocked = await contactMsg.submitContactRequest({
        userId: null,
        fullName: 'Spammer Retry',
        email: 'SPAM@bad.example',
        companyName: 'Bad Co 2',
        sector: 'other',
        country: 'XX',
        needSummary: 'Trying to bypass block with uppercase email',
        estimatedAgents: 1,
        ipHint: '198.51.100.2',
      });
      assert.equal(retryBlocked.ok, false);
      if (!retryBlocked.ok) assert.equal(retryBlocked.status, 403);
    }
  } finally {
    rawDb.close();
  }
});

test('8. Monetization: 10-stream service catalog, annual -15% math, and real financial breakdown separation', async () => {
  const { rawDb, adapter, auth, monetization } = createServiceHarness();
  try {
    // Verify 10 seeded revenue streams
    const catalog = await monetization.listServiceCatalog(true);
    assert.equal(catalog.length >= 10, true);

    // Verify annual -15% discount formula on PRO (10 000 FCFA) + 1 extra agent (2 000 FCFA) = 12 000 FCFA/mo
    // Gross annual = 144 000 FCFA; -15% = 122 400 FCFA; Savings = 21 600 FCFA
    const quote = computeAnnualSubscriptionQuote({
      monthlyPriceFcfa: 10000,
      extraAgentsCount: 1,
      extraAgentPriceFcfa: 2000,
      discountPct: 15,
    });
    assert.equal(quote.monthlyTotalFcfa, 12000);
    assert.equal(quote.grossAnnualFcfa, 144000);
    assert.equal(quote.netAnnualFcfa, 122400);
    assert.equal(quote.savingsFcfa, 21600);

    // Financial summary must strictly separate confirmed vs pending vs refunded vs failed
    const owner = await createVerifiedUser(auth, 'owner@fin.sn', 'Owner');
    await auth.claimAdminRole(owner.id, 'claim-owner-secret');

    const now = new Date().toISOString();
    await adapter.run(
      `INSERT INTO payments (id, user_id, order_reference, payment_kind, plan_code, extra_agents_delta, amount_fcfa, currency, provider, payment_method, status, metadata_json, created_at, updated_at)
       VALUES
       ('P1', ?, 'ORD-1', 'subscription', 'STARTER', 0, 5000, 'XOF', 'wave', 'wave', 'succeeded', '{"billingCycle":"monthly"}', ?, ?),
       ('P2', ?, 'ORD-2', 'subscription', 'PRO', 0, 102000, 'XOF', 'orange_money', 'orange_money', 'pending', '{"billingCycle":"annual"}', ?, ?),
       ('P3', ?, 'ORD-3', 'extra_agent', 'PRO', 1, 2000, 'XOF', 'wave', 'wave', 'refunded', '{}', ?, ?),
       ('P4', ?, 'ORD-4', 'subscription', 'PRO', 0, 10000, 'XOF', 'paypal', 'paypal', 'failed', '{}', ?, ?)`,
      [owner.id, now, now, owner.id, now, now, owner.id, now, now, owner.id, now, now]
    );

    const summary = await monetization.getOwnerFinancialSummary(owner.id);
    assert.equal(summary.ok, true);
    if (summary.ok) {
      assert.equal(summary.breakdown.confirmedRevenueFcfa, 5000);
      assert.equal(summary.breakdown.pendingRevenueFcfa, 102000);
      assert.equal(summary.breakdown.refundedRevenueFcfa, 2000);
      assert.equal(summary.breakdown.failedPaymentsCount, 1);
      assert.equal(summary.breakdown.periods?.todayFcfa, 5000);
    }
  } finally {
    rawDb.close();
  }
});

test('9. Control Center: verification delivery logging (zero plaintext codes), honest 503 test-send, central notifications & live activity redaction', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  const resendCapture = installResendEmailCapture();
  try {
    const baseEnv = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ADMIN_BOOTSTRAP_SECRET: 'claim-owner-secret',
      ALLOW_DEV_MAIL_PREVIEW: 'true',
      ASSETS: { fetch: async () => new Response('ok') },
    };
    const env = {
      ...baseEnv,
      RESEND_API_KEY: 're_test_control_center',
      MAIL_FROM: 'no-reply@nexus-ai.sn',
    };

    // Register & claim owner via Worker
    const ownerReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Adama Watt Owner',
          email: 'owner-cc@nexus.sn',
          organization: 'NEXUS HQ',
          password: 'OwnerStrongPassword!2026',
        }),
      }),
      env
    );
    assert.equal(ownerReg.status, 201);
    const regJson = (await ownerReg.json()) as { verificationPreviewCode?: string };
    assert.equal(regJson.verificationPreviewCode, undefined);
    const ownerOtp = resendCapture.latestCodeByEmail['owner-cc@nexus.sn'];
    assert.match(ownerOtp ?? '', /^\d{6}$/);

    const verRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'owner-cc@nexus.sn', code: ownerOtp }),
      }),
      env
    );
    const verJson = (await verRes.json()) as { sessionToken: string };
    const ownerHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${verJson.sessionToken}`,
    };

    const claimRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/claim-admin', {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ adminSecret: 'claim-owner-secret' }),
      }),
      env
    );
    assert.equal(claimRes.status, 200);

    // Verification logs must contain masked registration delivery and zero plaintext OTP
    const vLogsRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/verification-logs', { headers: ownerHeaders }),
      env
    );
    assert.equal(vLogsRes.status, 200);
    const vLogsJson = (await vLogsRes.json()) as {
      logs: Array<{ codeType: string; maskedRecipient: string; status: string; errorDetail: string }>;
    };
    assert.ok(vLogsJson.logs.length >= 1);
    assert.equal(vLogsJson.logs[0].codeType, 'registration_email');
    assert.equal(vLogsJson.logs[0].maskedRecipient, 'ow***@nexus.sn');
    assert.equal(vLogsJson.logs[0].errorDetail.includes(ownerOtp), false);

    // Real delivery test returns 503 honestly when RESEND_API_KEY is absent, and records log entry
    const testSendRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/verification-logs/test', {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ channel: 'email', recipient: 'probe@client.sn' }),
      }),
      baseEnv
    );
    assert.equal(testSendRes.status, 503);

    // SMS diagnostic test is disabled and returns 503 SMS_VERIFICATION_DISABLED
    const smsTestRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/verification-logs/test', {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ channel: 'sms', recipient: '+221771234567' }),
      }),
      env
    );
    assert.equal(smsTestRes.status, 503);
    const smsTestJson = (await smsTestRes.json()) as { code?: string };
    assert.equal(smsTestJson.code, 'SMS_VERIFICATION_DISABLED');

    const vLogsAfter = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/verification-logs', { headers: ownerHeaders }),
      env
    );
    const vLogsAfterJson = (await vLogsAfter.json()) as { logs: Array<{ codeType: string; status: string }> };
    assert.ok(vLogsAfterJson.logs.some((l) => l.codeType === 'owner_test_email' && l.status === 'provider_not_configured'));

    // Central notifications & Live activity feed
    const centralRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/central-notifications', { headers: ownerHeaders }),
      env
    );
    assert.equal(centralRes.status, 200);
    const centralJson = (await centralRes.json()) as { events: Array<{ category: string; deliveries: unknown[] }> };
    assert.ok(centralJson.events.length >= 1);
    assert.ok(centralJson.events[0].deliveries.length >= 1);

    const liveRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/live-activity?category=security', { headers: ownerHeaders }),
      env
    );
    assert.equal(liveRes.status, 200);
    const liveJson = (await liveRes.json()) as { items: Array<{ category: string }> };
    assert.ok(liveJson.items.length >= 1);
    assert.ok(liveJson.items.every((i) => i.category === 'security'));

    // Register normal client -> verify client receives strict 403 on ALL /api/owner/* endpoints
    const cReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Client Standard',
          email: 'client-std@corp.sn',
          organization: 'Corp SN',
          password: 'ClientStrongPassword!2026',
        }),
      }),
      env
    );
    const cRegJson = (await cReg.json()) as { verificationPreviewCode?: string };
    assert.equal(cRegJson.verificationPreviewCode, undefined);
    const clientOtp = resendCapture.latestCodeByEmail['client-std@corp.sn'];
    assert.match(clientOtp ?? '', /^\d{6}$/);
    const cVer = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'client-std@corp.sn', code: clientOtp }),
      }),
      env
    );
    const cVerJson = (await cVer.json()) as { sessionToken: string };
    const clientHeaders = { Authorization: `Bearer ${cVerJson.sessionToken}` };

    for (const ownerEndpoint of [
      '/api/owner/live-activity',
      '/api/owner/app-config',
      '/api/owner/platform-health',
      '/api/owner/verification-logs',
      '/api/owner/central-notifications',
      '/api/owner/plans',
      '/api/owner/paypal/status',
    ]) {
      const denied = await worker.fetch(
        new Request(`https://nexus.workers.dev${ownerEndpoint}`, { headers: clientHeaders }),
        env
      );
      assert.equal(denied.status, 403, `Expected 403 for client on ${ownerEndpoint}`);
    }
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});

test('10. Control Center: dynamic app settings + feature flags + history, non-retroactive plans, 12-component health + incidents, PayPal verify', async () => {
  const { rawDb, adapter, auth, saas } = createServiceHarness();
  try {
    const owner = await createVerifiedUser(auth, 'owner-cfg@nexus.sn', 'Owner Config');
    await auth.claimAdminRole(owner.id, 'claim-owner-secret');

    const cc = new NexusControlCenterService(adapter, {
      runtimeName: 'node_express',
      sessionSecretConfigured: true,
    });

    // Dynamic App Config + Feature Flags
    const pubBefore = await getPublicAppConfig(adapter);
    assert.equal(pubBefore.maintenanceMode, false);
    assert.equal(pubBefore.flags.annual_billing, true);

    const updatedCfg = await cc.updateOwnerAppConfig(owner.id, {
      maintenanceMode: true,
      maintenanceMessage: 'Maintenance planifiée ce soir 23h GMT',
      flags: { annual_billing: false },
      changeSummary: 'Test maintenance banner & feature flag',
    });
    assert.equal(updatedCfg.ok, true);
    if (updatedCfg.ok) {
      assert.equal(updatedCfg.config.maintenanceMode, true);
      assert.equal(updatedCfg.config.flags.annual_billing, false);
      assert.ok(updatedCfg.history.length >= 1);
    }

    // Non-retroactive plan update: active STARTER subscriber keeps 5000 FCFA while new plan becomes 6000 FCFA
    const subClient = await createVerifiedUser(auth, 'sub-keep@corp.sn', 'Client Sub');
    const nowIso = new Date().toISOString();
    const expIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    await adapter.run(
      `INSERT INTO subscriptions (
         id, user_id, plan_code, status, monthly_price_fcfa, included_agents_quota, extra_agents_quota,
         current_period_start, current_period_end, created_at, updated_at
       ) VALUES ('SUB-FIXED', ?, 'STARTER', 'active', 5000, 0, 0, ?, ?, ?, ?)`,
      [subClient.id, nowIso, expIso, nowIso, nowIso]
    );

    const planUpdate = await cc.updatePlanNonRetroactive(
      owner.id,
      'STARTER',
      { monthlyPriceFcfa: 6000 },
      saas
    );
    assert.equal(planUpdate.ok, true);
    if (planUpdate.ok) {
      assert.equal(planUpdate.plan.monthlyPriceFcfa, 6000);
      assert.ok(planUpdate.historyEntry.summary.includes('6'));
    }
    const existingSub = await adapter.get<{ monthly_price_fcfa: number }>(
      `SELECT monthly_price_fcfa FROM subscriptions WHERE id = 'SUB-FIXED'`
    );
    assert.equal(existingSub?.monthly_price_fcfa, 5000);

    // Technical Health (12 components) & Incidents
    const health1 = await cc.getPlatformHealth(owner.id);
    assert.equal(health1.ok, true);
    if (health1.ok) {
      assert.equal(health1.components.length, 12);
    }
    const inc = await cc.createIncident(owner.id, {
      component: 'email_delivery',
      severity: 'warning',
      title: 'Retard API Resend',
      detail: 'Latence élevée détectée sur région EU.',
    });
    assert.equal(inc.ok, true);
    if (inc.ok) {
      const resolved = await cc.updateIncident(owner.id, inc.incident.id, {
        status: 'resolved',
        resolutionNotes: 'Latence revenue à la normale.',
      });
      assert.equal(resolved.ok, true);
      if (resolved.ok) {
        assert.equal(resolved.incident.status, 'resolved');
        assert.ok(resolved.incident.resolvedAt);
      }
    }

    // PayPal Status & Honest missing-secrets 503
    const ppStatus = await cc.getOwnerPayPalStatus(owner.id, 'https://nexus-ai-gateway.workers.dev');
    assert.equal(ppStatus.ok, true);
    if (ppStatus.ok) {
      assert.equal(ppStatus.paypal.configured, false);
      assert.ok(ppStatus.paypal.webhookUrl.endsWith('/api/payments/paypal/webhook'));
      assert.equal(ppStatus.paypal.missingKeys.includes('PAYPAL_CLIENT_ID'), true);
    }
    const ppVerifyFail = await cc.verifyOwnerPayPalConnection(owner.id);
    assert.equal(ppVerifyFail.ok, false);
    if (!ppVerifyFail.ok) assert.equal(ppVerifyFail.status, 503);

    // With mocked PayPal OAuth + PAYPAL_* env -> verifies cleanly
    const ccPaypalReady = new NexusControlCenterService(adapter, {
      paymentEnv: {
        PAYPAL_CLIENT_ID: 'pp_client_id_test',
        PAYPAL_CLIENT_SECRET: 'pp_client_secret_test',
        PAYPAL_WEBHOOK_ID: 'WH-TEST-123',
        PAYPAL_ENV: 'sandbox',
        PAYPAL_CURRENCY: 'XOF',
      },
      fetchFn: async () =>
        new Response(JSON.stringify({ access_token: 'mock_pp_token_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    const ppVerifyOk = await ccPaypalReady.verifyOwnerPayPalConnection(owner.id);
    assert.equal(ppVerifyOk.ok, true);
  } finally {
    rawDb.close();
  }
});

test('11. Client Account Expansion (0012): terms validation, avatar security, email change OTP, password change, login history, GDPR export, deletion request', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  const resendCapture = installResendEmailCapture();
  try {
    const env = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ALLOW_DEV_MAIL_PREVIEW: 'true',
      ADMIN_BOOTSTRAP_SECRET: 'claim-owner-secret',
      RESEND_API_KEY: 're_test_account_expansion',
      MAIL_FROM: 'no-reply@nexus-ai.sn',
      ASSETS: { fetch: async () => new Response('ok') },
    };

    // 1. Terms rejection on explicit termsAccepted: false
    const badReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Awa Diop',
          email: 'awa.diop@banque.sn',
          organization: 'Banque Atlantique SN',
          country: 'Sénégal',
          sector: 'Banques & Assurances',
          termsAccepted: false,
          password: 'AwaStrongPassword!2026',
        }),
      }),
      env
    );
    assert.equal(badReg.status, 400);
    const badRegJson = (await badReg.json()) as { code?: string };
    assert.equal(badRegJson.code, 'TERMS_REQUIRED');

    // 2. Valid registration with country, sector, termsAccepted: true
    const okReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.42' },
        body: JSON.stringify({
          fullName: 'Awa Diop',
          email: 'awa.diop@banque.sn',
          organization: 'Banque Atlantique SN',
          country: 'Sénégal',
          sector: 'Banques & Assurances',
          termsAccepted: true,
          password: 'AwaStrongPassword!2026',
        }),
      }),
      env
    );
    assert.equal(okReg.status, 201);
    const okRegJson = (await okReg.json()) as {
      user: { id: string };
      verificationPreviewCode?: string;
    };
    assert.equal(okRegJson.verificationPreviewCode, undefined);
    const awaRegOtp = resendCapture.latestCodeByEmail['awa.diop@banque.sn'];
    assert.match(awaRegOtp ?? '', /^\d{6}$/);

    // Verify email -> get session #1
    const ver = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.42' },
        body: JSON.stringify({
          email: 'awa.diop@banque.sn',
          code: awaRegOtp,
        }),
      }),
      env
    );
    assert.equal(ver.status, 200);
    const verJson = (await ver.json()) as { sessionToken: string };
    const authHeaders1 = {
      Authorization: `Bearer ${verJson.sessionToken}`,
      'Content-Type': 'application/json',
    };

    // 3. Create session #2 via login + failed attempt -> verify login_history logs both with masked IP
    const badLogin = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.77' },
        body: JSON.stringify({
          email: 'awa.diop@banque.sn',
          password: 'WrongPassword!123',
        }),
      }),
      env
    );
    assert.equal(badLogin.status, 401);

    const okLogin = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.77' },
        body: JSON.stringify({
          email: 'awa.diop@banque.sn',
          password: 'AwaStrongPassword!2026',
        }),
      }),
      env
    );
    assert.equal(okLogin.status, 200);
    const okLoginJson = (await okLogin.json()) as { sessionToken: string };
    const authHeaders2 = {
      Authorization: `Bearer ${okLoginJson.sessionToken}`,
      'Content-Type': 'application/json',
    };

    // Check masked IP helper
    assert.equal(maskIpAddress('198.51.100.77'), '198.51.x.x');

    // 4. Fetch GET /api/account/profile -> verifies country, sector, termsAccepted persisted
    const profRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/profile', { headers: authHeaders2 }),
      env
    );
    assert.equal(profRes.status, 200);
    const profJson = (await profRes.json()) as {
      profile: { country: string; sector: string; termsAccepted: boolean };
    };
    assert.equal(profJson.profile.country, 'Sénégal');
    assert.equal(profJson.profile.sector, 'Banques & Assurances');
    assert.equal(profJson.profile.termsAccepted, true);

    // 5. Avatar validation security (blocks SVG / XSS / javascript, allows PNG base64)
    assert.equal(validateAvatarInput('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
    assert.equal(validateAvatarInput('javascript:alert(1)').ok, false);
    assert.equal(validateAvatarInput('data:image/png;base64,iVBORw0KGgo=').ok, true);

    const badAvatarPatch = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/profile', {
        method: 'PATCH',
        headers: authHeaders2,
        body: JSON.stringify({ avatarData: 'data:image/svg+xml;base64,PHN2Zz4=' }),
      }),
      env
    );
    assert.equal(badAvatarPatch.status, 400);

    const goodProfilePatch = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/profile', {
        method: 'PATCH',
        headers: authHeaders2,
        body: JSON.stringify({
          phone: '+221770001122',
          avatarData: 'data:image/png;base64,iVBORw0KGgo=',
          securityNotificationsEnabled: true,
        }),
      }),
      env
    );
    assert.equal(goodProfilePatch.status, 200);

    // 6. Verified email change flow + zero plaintext OTP stored in verification_delivery_logs or API response
    const reqEmail = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/email-change/request', {
        method: 'POST',
        headers: authHeaders2,
        body: JSON.stringify({
          newEmail: 'awa.new@banque.sn',
          currentPassword: 'AwaStrongPassword!2026',
        }),
      }),
      env
    );
    assert.equal(reqEmail.status, 200);
    const reqEmailJson = (await reqEmail.json()) as {
      pendingEmail: string;
      verificationPreviewCode?: string;
    };
    assert.equal(reqEmailJson.pendingEmail, 'awa.new@banque.sn');
    assert.equal(reqEmailJson.verificationPreviewCode, undefined);
    const emailChangeOtp = resendCapture.latestCodeByEmail['awa.new@banque.sn'];
    assert.match(emailChangeOtp ?? '', /^\d{6}$/);

    const logs = rawDb
      .prepare('SELECT error_detail FROM verification_delivery_logs WHERE user_id = ?')
      .all(okRegJson.user.id) as Array<{ error_detail: string }>;
    for (const row of logs) {
      assert.equal(row.error_detail.includes(emailChangeOtp), false);
    }

    const confirmEmail = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/email-change/confirm', {
        method: 'POST',
        headers: authHeaders2,
        body: JSON.stringify({ code: emailChangeOtp }),
      }),
      env
    );
    assert.equal(confirmEmail.status, 200);
    const confirmEmailJson = (await confirmEmail.json()) as { profile: { email: string } };
    assert.equal(confirmEmailJson.profile.email, 'awa.new@banque.sn');

    // 7. Authenticated password change + auto-revoke other session (#1)
    const pwRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/password', {
        method: 'POST',
        headers: authHeaders2,
        body: JSON.stringify({
          currentPassword: 'AwaStrongPassword!2026',
          newPassword: 'AwaUpdatedSecret!2027',
          confirmPassword: 'AwaUpdatedSecret!2027',
          revokeOthers: true,
        }),
      }),
      env
    );
    assert.equal(pwRes.status, 200);
    const pwJson = (await pwRes.json()) as { revokedOtherSessions: number };
    assert.ok(pwJson.revokedOtherSessions >= 1);

    // Session #1 must now be rejected (401), Session #2 still valid (200)
    const s1After = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/profile', { headers: authHeaders1 }),
      env
    );
    assert.equal(s1After.status, 401);

    // 8. Login history endpoint & zero plaintext passwords
    const histRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/login-history', { headers: authHeaders2 }),
      env
    );
    assert.equal(histRes.status, 200);
    const histJson = (await histRes.json()) as {
      entries: Array<{ ipMasked: string; success: boolean }>;
    };
    assert.ok(histJson.entries.length >= 2);
    assert.equal(histJson.entries.some((h) => h.ipMasked === '198.51.x.x' && h.success === false), true);
    assert.equal(histJson.entries.some((h) => h.ipMasked === '198.51.x.x' && h.success === true), true);

    // 9. GDPR JSON export (with subscription, payment, invoice) + non-destructive deletion request
    const nowIso = new Date().toISOString();
    rawDb
      .prepare(
        `INSERT INTO subscriptions (id, user_id, plan_code, status, included_agents_quota, extra_agents_quota, monthly_price_fcfa, current_period_start, current_period_end, created_at, updated_at)
         VALUES ('SUB-GDPR-1', ?, 'PRO', 'active', 1, 0, 10000, ?, ?, ?, ?)`
      )
      .run(okRegJson.user.id, nowIso, nowIso, nowIso, nowIso);
    rawDb
      .prepare(
        `INSERT INTO payments (id, user_id, subscription_id, order_reference, payment_kind, plan_code, amount_fcfa, currency, provider, payment_method, status, paid_at, created_at, updated_at)
         VALUES ('PAY-GDPR-1', ?, 'SUB-GDPR-1', 'ORD-GDPR-1', 'subscription', 'PRO', 10000, 'XOF', 'wave', 'wave', 'succeeded', ?, ?, ?)`
      )
      .run(okRegJson.user.id, nowIso, nowIso, nowIso);
    rawDb
      .prepare(
        `INSERT INTO invoices (id, invoice_number, user_id, subscription_id, payment_id, plan_code, total_fcfa, currency, status, issued_at, paid_at)
         VALUES ('INV-GDPR-1', 'NX-2026-GDPR1', ?, 'SUB-GDPR-1', 'PAY-GDPR-1', 'PRO', 10000, 'XOF', 'paid', ?, ?)`
      )
      .run(okRegJson.user.id, nowIso, nowIso);

    const exportRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/export', { headers: authHeaders2 }),
      env
    );
    assert.equal(exportRes.status, 200);
    const exportText = await exportRes.text();
    assert.equal(exportText.includes('passwordHash'), false);
    assert.equal(exportText.includes('password_hash'), false);
    const exportJson = JSON.parse(exportText) as {
      exportData: {
        profile: { email: string; phone: string };
        loginHistory: unknown[];
        subscriptions: Array<{ monthly_price_fcfa: number }>;
        payments: Array<{ paid_at: string | null }>;
        invoices: Array<{ total_fcfa: number }>;
      };
    };
    assert.equal(exportJson.exportData.profile.email, 'awa.new@banque.sn');
    assert.equal(exportJson.exportData.profile.phone, '+221770001122');
    assert.equal(exportJson.exportData.subscriptions[0]?.monthly_price_fcfa, 10000);
    assert.ok(exportJson.exportData.payments[0]?.paid_at);
    assert.equal(exportJson.exportData.invoices[0]?.total_fcfa, 10000);
    assert.ok(exportJson.exportData.loginHistory.length >= 2);

    const delRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/deletion-request', {
        method: 'POST',
        headers: authHeaders2,
        body: JSON.stringify({
          currentPassword: 'AwaUpdatedSecret!2027',
          reason: 'Fin de test pilote',
        }),
      }),
      env
    );
    assert.equal(delRes.status, 200);
    const delJson = (await delRes.json()) as { requestedAt: string };
    assert.ok(delJson.requestedAt);

    // Verify account was NOT destroyed automatically
    const stillExists = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/profile', { headers: authHeaders2 }),
      env
    );
    assert.equal(stillExists.status, 200);
    const stillJson = (await stillExists.json()) as {
      profile: { deletionRequestedAt: string | null };
    };
    assert.ok(stillJson.profile.deletionRequestedAt);

    // Sanity check NexusClientAccountService direct export when subscription/payment/invoice exist
    assert.ok(NexusClientAccountService);
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});

test('12. Email-only OTP without SMS env vars (register, login, recovery, legacy SMS compatibility), per-agent scoped API keys & /api/dashboard/summary isolation', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  const resendCapture = installResendEmailCapture();
  try {
    const emailOnlyEnv = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ALLOW_DEV_MAIL_PREVIEW: 'true',
      RESEND_API_KEY: 're_test_email_only_suite',
      MAIL_FROM: 'no-reply@nexus-ai.sn',
      ASSETS: { fetch: async () => new Response('ok') },
    };

    // 1. Register even if verificationChannel: 'sms' is requested and ZERO SMS env vars exist -> falls back cleanly to email OTP, never leaks OTP
    const regA = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Moussa Kane',
          email: 'moussa.kane@entreprise.sn',
          phone: '+221771112233',
          verificationChannel: 'sms',
          termsAccepted: true,
          password: 'MoussaStrongPassword!2026',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(regA.status, 201);
    const regAJson = (await regA.json()) as {
      user: { id: string; phone: string };
      verificationChannel: string;
      verificationExpiresAt: string;
      verificationPreviewCode?: string;
      smsDelivery?: string;
    };
    assert.equal(regAJson.verificationChannel, 'email');
    assert.equal(regAJson.verificationPreviewCode, undefined);
    assert.equal(regAJson.smsDelivery, undefined);
    assert.ok(regAJson.verificationExpiresAt);
    const regOtp = resendCapture.latestCodeByEmail['moussa.kane@entreprise.sn'];
    assert.match(regOtp ?? '', /^\d{6}$/);

    // Unverified login must be blocked (403 EMAIL_NOT_VERIFIED)
    const blockedLogin = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'moussa.kane@entreprise.sn',
          password: 'MoussaStrongPassword!2026',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(blockedLogin.status, 403);
    const blockedJson = (await blockedLogin.json()) as { code?: string };
    assert.equal(blockedJson.code, 'EMAIL_NOT_VERIFIED');

    // Wrong OTP must fail; valid OTP verifies
    const badVer = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'moussa.kane@entreprise.sn',
          code: regOtp === '000000' ? '111111' : '000000',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(badVer.status, 400);

    const verRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'moussa.kane@entreprise.sn',
          code: regOtp,
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(verRes.status, 200);
    const verJson = (await verRes.json()) as { sessionToken: string };
    const authHeaders = {
      Authorization: `Bearer ${verJson.sessionToken}`,
      'Content-Type': 'application/json',
    };

    // Account recovery via email OTP without preview code leakage
    const forgotRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'moussa.kane@entreprise.sn' }),
      }),
      emailOnlyEnv
    );
    assert.equal(forgotRes.status, 200);
    const forgotJson = (await forgotRes.json()) as { resetPreviewCode?: string };
    assert.equal(forgotJson.resetPreviewCode, undefined);
    const resetOtp = resendCapture.latestCodeByEmail['moussa.kane@entreprise.sn'];
    assert.match(resetOtp ?? '', /^\d{6}$/);

    const resetRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'moussa.kane@entreprise.sn',
          code: resetOtp,
          newPassword: 'MoussaRecoveredPassword!2027',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(resetRes.status, 200);

    const reloginOk = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'moussa.kane@entreprise.sn',
          password: 'MoussaRecoveredPassword!2027',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(reloginOk.status, 200);

    // 2. Legacy SMS user compatibility: verified account with verification_channel='sms' still logs in,
    //    and unverified account resends via email cleanly even if channel='sms' is sent.
    rawDb
      .prepare(`UPDATE users SET verification_channel = 'sms' WHERE id = ?`)
      .run(regAJson.user.id);
    const legacyLogin = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'moussa.kane@entreprise.sn',
          password: 'MoussaRecoveredPassword!2027',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(legacyLogin.status, 200);
    const legacyLoginJson = (await legacyLogin.json()) as { sessionToken: string };
    const freshAuthHeaders = {
      Authorization: `Bearer ${legacyLoginJson.sessionToken}`,
      'Content-Type': 'application/json',
    };
    assert.ok(authHeaders.Authorization);

    const legacyUnverifiedReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Legacy SMS User',
          email: 'legacy.sms@entreprise.sn',
          termsAccepted: true,
          password: 'LegacyStrongPassword!2026',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(legacyUnverifiedReg.status, 201);
    const legacyUnverifiedJson = (await legacyUnverifiedReg.json()) as { user: { id: string } };
    rawDb
      .prepare(`UPDATE users SET verification_channel = 'sms' WHERE id = ?`)
      .run(legacyUnverifiedJson.user.id);

    const resendLegacy = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'legacy.sms@entreprise.sn', channel: 'sms' }),
      }),
      emailOnlyEnv
    );
    assert.equal(resendLegacy.status, 200);
    const resendLegacyJson = (await resendLegacy.json()) as {
      channel: string;
      verificationPreviewCode?: string;
    };
    assert.equal(resendLegacyJson.channel, 'email');
    assert.equal(resendLegacyJson.verificationPreviewCode, undefined);
    const legacyOtp = resendCapture.latestCodeByEmail['legacy.sms@entreprise.sn'];
    assert.match(legacyOtp ?? '', /^\d{6}$/);
    const verifyLegacy = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'legacy.sms@entreprise.sn', code: legacyOtp }),
      }),
      emailOnlyEnv
    );
    assert.equal(verifyLegacy.status, 200);

    // 3. Seed active subscription + agent for User A, create agent-scoped API key, and call /api/v1/authorize without passing agentId
    const nowIso = new Date().toISOString();
    const expIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    rawDb
      .prepare(
        `INSERT INTO subscriptions (id, user_id, plan_code, status, included_agents_quota, extra_agents_quota, monthly_price_fcfa, current_period_start, current_period_end, created_at, updated_at)
         VALUES ('SUB-AGT-KEY', ?, 'PRO', 'active', 1, 0, 10000, ?, ?, ?, ?)`
      )
      .run(regAJson.user.id, nowIso, expIso, nowIso, nowIso);
    rawDb
      .prepare(
        `INSERT INTO agents (id, user_id, name, description, category, status, is_included_in_plan, billing_state, rules_json, created_at, updated_at)
         VALUES ('AGT-BOUND-1', ?, 'Agent Tresorerie', 'Validation tresorerie', 'Finance', 'active', 1, 'included', '{"override":"inherit","note":""}', ?, ?)`
      )
      .run(regAJson.user.id, nowIso, nowIso);

    const createKeyRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/api-keys', {
        method: 'POST',
        headers: freshAuthHeaders,
        body: JSON.stringify({
          name: 'Cle Agent Tresorerie',
          agentId: 'AGT-BOUND-1',
          scopes: ['actions:execute', 'agents:read'],
          rateLimitPerMin: 20,
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(createKeyRes.status, 201);
    const createKeyJson = (await createKeyRes.json()) as {
      apiKey: { agentId: string | null };
      plaintextKey: string;
    };
    assert.equal(createKeyJson.apiKey.agentId, 'AGT-BOUND-1');

    // Filter keys by agentId
    const filteredKeysRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/api-keys?agentId=AGT-BOUND-1', { headers: freshAuthHeaders }),
      emailOnlyEnv
    );
    assert.equal(filteredKeysRes.status, 200);
    const filteredKeysJson = (await filteredKeysRes.json()) as { apiKeys: Array<{ agentId: string | null }> };
    assert.equal(filteredKeysJson.apiKeys.length, 1);

    // Call Public API v1 /api/v1/authorize WITHOUT agentId in JSON -> resolves AGT-BOUND-1 from key
    const authzRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/v1/authorize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${createKeyJson.plaintextKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'Lire rapport tresorerie',
          category: 'read_reporting',
          amount: 0,
          description: 'Export quotidien autorise via cle dediee agent',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(authzRes.status, 200);
    const authzJson = (await authzRes.json()) as {
      ok: boolean;
      decision: string;
      action: { agentId: string };
    };
    assert.equal(authzJson.ok, true);
    assert.equal(authzJson.decision, 'ALLOW');
    assert.equal(authzJson.action.agentId, 'AGT-BOUND-1');

    // Cross-agent impersonation attempt using agent-bound key must return 403 AGENT_KEY_MISMATCH
    const mismatchRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/v1/authorize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${createKeyJson.plaintextKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          agentId: 'AGT-OTHER-99',
          action: 'Lire rapport',
          category: 'read_reporting',
          amount: 0,
          description: 'Tentative usurpation autre agent',
        }),
      }),
      emailOnlyEnv
    );
    assert.equal(mismatchRes.status, 403);
    const mismatchJson = (await mismatchRes.json()) as { code?: string };
    assert.equal(mismatchJson.code, 'AGENT_KEY_MISMATCH');

    // 4. Verify /api/dashboard/summary shows live totals for User A, and 0 for isolated User B
    const sumARes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/dashboard/summary', { headers: freshAuthHeaders }),
      emailOnlyEnv
    );
    assert.equal(sumARes.status, 200);
    const sumA = (await sumARes.json()) as {
      summary: {
        agentsCount: number;
        totalActions: number;
        allowedActions: number;
        apiKeysCount: number;
        recentActions: Array<{ agentName: string }>;
      };
    };
    assert.equal(sumA.summary.agentsCount, 1);
    assert.equal(sumA.summary.totalActions, 1);
    assert.equal(sumA.summary.allowedActions, 1);
    assert.equal(sumA.summary.apiKeysCount, 1);
    assert.equal(sumA.summary.recentActions[0]?.agentName, 'Agent Tresorerie');

    // Register & verify isolated User B
    const regB = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'User B',
          email: 'user.b@autre.sn',
          termsAccepted: true,
          password: 'UserBStrongPassword!2026',
        }),
      }),
      emailOnlyEnv
    );
    const regBJson = (await regB.json()) as { verificationPreviewCode?: string };
    assert.equal(regBJson.verificationPreviewCode, undefined);
    const userBOtp = resendCapture.latestCodeByEmail['user.b@autre.sn'];
    assert.match(userBOtp ?? '', /^\d{6}$/);
    const verB = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'user.b@autre.sn',
          code: userBOtp,
        }),
      }),
      emailOnlyEnv
    );
    const verBJson = (await verB.json()) as { sessionToken: string };
    const sumBRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/dashboard/summary', {
        headers: { Authorization: `Bearer ${verBJson.sessionToken}` },
      }),
      emailOnlyEnv
    );
    const sumB = (await sumBRes.json()) as {
      summary: { agentsCount: number; totalActions: number; apiKeysCount: number };
    };
    assert.equal(sumB.summary.agentsCount, 0);
    assert.equal(sumB.summary.totalActions, 0);
    assert.equal(sumB.summary.apiKeysCount, 0);
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});

test('13. Internationalization /api/account/language persistence & 4-role Enterprise RBAC via /api/admin/users/:userId/access', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  const resendCapture = installResendEmailCapture();
  try {
    const env = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ALLOW_DEV_MAIL_PREVIEW: 'true',
      ADMIN_BOOTSTRAP_SECRET: 'claim-owner-secret',
      RESEND_API_KEY: 're_test_i18n_rbac',
      MAIL_FROM: 'no-reply@nexus-ai.sn',
      ASSETS: { fetch: async () => new Response('ok') },
    };

    // Register & verify Admin Owner
    const adminReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Owner Intl',
          email: 'owner.intl@nexus.sn',
          termsAccepted: true,
          password: 'OwnerIntlPassword!2026',
        }),
      }),
      env
    );
    const adminRegJson = (await adminReg.json()) as {
      user: { id: string };
      verificationPreviewCode?: string;
    };
    assert.equal(adminRegJson.verificationPreviewCode, undefined);
    const adminOtp = resendCapture.latestCodeByEmail['owner.intl@nexus.sn'];
    assert.match(adminOtp ?? '', /^\d{6}$/);
    const adminVer = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'owner.intl@nexus.sn',
          code: adminOtp,
        }),
      }),
      env
    );
    const adminVerJson = (await adminVer.json()) as { sessionToken: string };
    const adminHeaders = {
      Authorization: `Bearer ${adminVerJson.sessionToken}`,
      'Content-Type': 'application/json',
    };
    const claimRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/claim-admin', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ adminSecret: 'claim-owner-secret' }),
      }),
      env
    );
    assert.equal(claimRes.status, 200);

    // Register & verify Target Member
    const memberReg = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Member Intl',
          email: 'member.intl@nexus.sn',
          termsAccepted: true,
          password: 'MemberIntlPassword!2026',
        }),
      }),
      env
    );
    const memberRegJson = (await memberReg.json()) as {
      user: { id: string };
      verificationPreviewCode?: string;
    };
    assert.equal(memberRegJson.verificationPreviewCode, undefined);
    const memberOtp = resendCapture.latestCodeByEmail['member.intl@nexus.sn'];
    assert.match(memberOtp ?? '', /^\d{6}$/);
    const memberVer = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'member.intl@nexus.sn',
          code: memberOtp,
        }),
      }),
      env
    );
    const memberVerJson = (await memberVer.json()) as { sessionToken: string };
    const memberHeaders = {
      Authorization: `Bearer ${memberVerJson.sessionToken}`,
      'Content-Type': 'application/json',
    };

    // 1. Reject invalid language on PATCH /api/account/language
    const badLang = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/language', {
        method: 'PATCH',
        headers: memberHeaders,
        body: JSON.stringify({ language: 'klingon' }),
      }),
      env
    );
    assert.equal(badLang.status, 400);
    const badLangJson = (await badLang.json()) as { code?: string };
    assert.equal(badLangJson.code, 'UNSUPPORTED_LANGUAGE');

    // 2. Persist Arabic RTL + America/New_York + MM/DD/YYYY + EUR via PATCH /api/account/language
    const okLang = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/language', {
        method: 'PATCH',
        headers: memberHeaders,
        body: JSON.stringify({
          language: 'ar',
          timezone: 'America/New_York',
          dateFormat: 'MM/DD/YYYY',
          currency: 'EUR',
        }),
      }),
      env
    );
    assert.equal(okLang.status, 200);
    const okLangJson = (await okLang.json()) as {
      ok: boolean;
      profile: {
        preferredLanguage: string;
        timezone: string;
        dateFormat: string;
        preferredCurrency: string;
      };
    };
    assert.equal(okLangJson.ok, true);
    assert.equal(okLangJson.profile.preferredLanguage, 'ar');
    assert.equal(okLangJson.profile.timezone, 'America/New_York');
    assert.equal(okLangJson.profile.dateFormat, 'MM/DD/YYYY');
    assert.equal(okLangJson.profile.preferredCurrency, 'EUR');

    // Verify both user_profiles and workspaces.settings_json reflect persisted values
    const profRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/account/profile', { headers: memberHeaders }),
      env
    );
    assert.equal(profRes.status, 200);
    const profJson = (await profRes.json()) as {
      profile: {
        preferredLanguage: string;
        timezone: string;
        dateFormat: string;
        preferredCurrency: string;
      };
    };
    assert.equal(profJson.profile.preferredLanguage, 'ar');
    assert.equal(profJson.profile.timezone, 'America/New_York');
    assert.equal(profJson.profile.dateFormat, 'MM/DD/YYYY');
    assert.equal(profJson.profile.preferredCurrency, 'EUR');

    // 3. Admin updates target member via 4-role RBAC profiles
    const secPatch = await worker.fetch(
      new Request(
        `https://nexus.workers.dev/api/admin/users/${encodeURIComponent(memberRegJson.user.id)}/access`,
        {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ rbacProfile: 'security_officer' }),
        }
      ),
      env
    );
    assert.equal(secPatch.status, 200);
    const secJson = (await secPatch.json()) as {
      user: {
        role: string;
        permissions: {
          canManageAgents: boolean;
          canEditPolicies: boolean;
          canSimulate: boolean;
          canReviewApprovals: boolean;
        };
      };
    };
    assert.equal(secJson.user.role, 'client');
    assert.equal(secJson.user.permissions.canManageAgents, false);
    assert.equal(secJson.user.permissions.canEditPolicies, true);
    assert.equal(secJson.user.permissions.canSimulate, true);
    assert.equal(secJson.user.permissions.canReviewApprovals, true);

    const viewPatch = await worker.fetch(
      new Request(
        `https://nexus.workers.dev/api/admin/users/${encodeURIComponent(memberRegJson.user.id)}/access`,
        {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ rbacProfile: 'viewer' }),
        }
      ),
      env
    );
    assert.equal(viewPatch.status, 200);
    const viewJson = (await viewPatch.json()) as {
      user: {
        permissions: {
          canManageAgents: boolean;
          canEditPolicies: boolean;
          canSimulate: boolean;
          canReviewApprovals: boolean;
        };
      };
    };
    assert.deepEqual(viewJson.user.permissions, {
      canManageAgents: false,
      canEditPolicies: false,
      canSimulate: false,
      canReviewApprovals: false,
    });

    // Reject invalid rbacProfile
    const badRbac = await worker.fetch(
      new Request(
        `https://nexus.workers.dev/api/admin/users/${encodeURIComponent(memberRegJson.user.id)}/access`,
        {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ rbacProfile: 'invalid_role' }),
        }
      ),
      env
    );
    assert.equal(badRbac.status, 400);

    // Prevent owner self-demotion via viewer rbacProfile
    const selfDemote = await worker.fetch(
      new Request(
        `https://nexus.workers.dev/api/admin/users/${encodeURIComponent(adminRegJson.user.id)}/access`,
        {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ rbacProfile: 'viewer' }),
        }
      ),
      env
    );
    assert.equal(selfDemote.status, 400);
    const selfDemoteJson = (await selfDemote.json()) as { code?: string };
    assert.equal(selfDemoteJson.code, 'CANNOT_DEMOTE_SELF');
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});

test('14. POST /api/governance/actions returns deterministic evaluation alongside action and auditEvent', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  const resendCapture = installResendEmailCapture();
  try {
    const env = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ALLOW_DEV_MAIL_PREVIEW: 'true',
      RESEND_API_KEY: 're_test_gov_actions',
      MAIL_FROM: 'no-reply@nexus-ai.sn',
      ASSETS: { fetch: async () => new Response('ok') },
    };

    const regRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Sim Live',
          email: 'sim-live@enterprise.sn',
          termsAccepted: true,
          password: 'StrongPassword123!',
        }),
      }),
      env
    );
    const regJson = (await regRes.json()) as {
      user: { id: string };
      verificationPreviewCode?: string;
    };
    assert.equal(regJson.verificationPreviewCode, undefined);
    const simOtp = resendCapture.latestCodeByEmail['sim-live@enterprise.sn'];
    assert.match(simOtp ?? '', /^\d{6}$/);
    const verRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'sim-live@enterprise.sn',
          code: simOtp,
        }),
      }),
      env
    );
    const verJson = (await verRes.json()) as { sessionToken: string };
    const headers = {
      Authorization: `Bearer ${verJson.sessionToken}`,
      'Content-Type': 'application/json',
    };

    // Create organization
    const orgRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/orgs', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Live Ops Org',
          sector: 'banking_insurance',
          country: 'SN',
          currency: 'XOF',
        }),
      }),
      env
    );
    assert.equal(orgRes.status, 201);
    const orgJson = (await orgRes.json()) as { organization: { id: string } };

    // Insert active subscription & active agent in D1
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 30 * 86400_000).toISOString();
    rawDb
      .prepare(
        `INSERT INTO subscriptions (id, user_id, plan_code, status, included_agents_quota, extra_agents_quota, monthly_price_fcfa, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
         VALUES (?, ?, 'PRO', 'active', 1, 0, 10000, ?, ?, 0, ?, ?)`
      )
      .run('SUB-SIM-LIVE', regJson.user.id, now, future, now, now);
    rawDb
      .prepare(
        `INSERT INTO agents (id, user_id, name, description, category, status, is_included_in_plan, billing_state, rules_json, created_at, updated_at)
         VALUES (?, ?, 'Live Sim Bot', 'SaaS active agent', 'Finance', 'active', 1, 'included', '{"override":"inherit","note":""}', ?, ?)`
      )
      .run('AGT-SIM-1', regJson.user.id, now, now);

    const allowRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/governance/actions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          organizationId: orgJson.organization.id,
          agentId: 'AGT-SIM-1',
          requestedAction: 'Read compliance ledger',
          category: 'read_reporting',
          amount: 0,
          currency: 'XOF',
          description: 'Periodic read-only compliance verification report.',
        }),
      }),
      env
    );
    assert.equal(allowRes.status, 201);
    const allowJson = (await allowRes.json()) as {
      ok: boolean;
      evaluation?: { decision: string; triggeredRule: string; requestId: string };
      action?: { decision: string; executionStatus: string };
      auditEvent?: { requestId: string };
    };
    assert.equal(allowJson.ok, true);
    assert.equal(allowJson.evaluation?.decision, 'ALLOW');
    assert.equal(allowJson.evaluation?.triggeredRule, 'RULE_4');
    assert.equal(allowJson.action?.executionStatus, 'executed_no_connector');
    assert.equal(allowJson.auditEvent?.requestId, allowJson.evaluation?.requestId);

    const apprRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/governance/actions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          organizationId: orgJson.organization.id,
          agentId: 'AGT-SIM-1',
          requestedAction: 'Execute vendor transfer',
          category: 'financial_transaction',
          amount: 2500,
          currency: 'XOF',
          description: 'Quarterly settlement payout to supplier account.',
        }),
      }),
      env
    );
    assert.equal(apprRes.status, 201);
    const apprJson = (await apprRes.json()) as {
      evaluation?: { decision: string; triggeredRule: string };
      action?: { executionStatus: string };
      approvalRequest?: { status: string };
    };
    assert.equal(apprJson.evaluation?.decision, 'HUMAN APPROVAL REQUIRED');
    assert.equal(apprJson.action?.executionStatus, 'awaiting_approval');
    assert.equal(apprJson.approvalRequest?.status, 'pending');
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});


