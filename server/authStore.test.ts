import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  NexusAuthService,
  hashPassword,
  verifyPassword,
  createNodeAuthService,
} from './authStore.ts';
import { createTransactionalEmailHooks, resolveEmailProvider } from './emailService.ts';
import { apiRequest } from '../src/lib/apiClient.ts';

function createTempAuthService(options?: { adminBootstrapSecret?: string }): {
  service: NexusAuthService;
  capturedVerificationCodes: Record<string, string>;
  capturedResetCodes: Record<string, string>;
  cleanup: () => void;
} {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-sqlite-auth-'));
  const dbFilePath = path.join(dir, 'nexus-test.db');
  const capturedVerificationCodes: Record<string, string> = {};
  const capturedResetCodes: Record<string, string> = {};
  const { service, adapter } = createNodeAuthService({
    dbFilePath,
    sessionSecret: 'nexus-test-hmac-secret-minimum-32-chars',
    adminBootstrapSecret: options?.adminBootstrapSecret,
    allowPreviewCodes: false,
    emailHooks: {
      sendVerificationEmail: async ({ to, code }) => {
        capturedVerificationCodes[to.toLowerCase()] = code;
        return { delivered: true, channel: 'resend', detail: 'Mock Resend verification email' };
      },
      sendPasswordResetEmail: async ({ to, code }) => {
        capturedResetCodes[to.toLowerCase()] = code;
        return { delivered: true, channel: 'resend', detail: 'Mock Resend reset email' };
      },
    },
  });
  return {
    service,
    capturedVerificationCodes,
    capturedResetCodes,
    cleanup: () => {
      adapter.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('PBKDF2-SHA256 hashes and verifies valid passwords and rejects wrong passwords', async () => {
  const hash = await hashPassword('NexusPass2026!');
  assert.ok(hash.startsWith('pbkdf2_sha256$100000$'));
  assert.equal(await verifyPassword('NexusPass2026!', hash), true);
  assert.equal(await verifyPassword('WrongPass2026!', hash), false);
});

test('1-5 & 7: Full auth lifecycle (register, verify email, login, wrong pw + brute-force, multi-device, logout, password reset)', async () => {
  const { service, capturedVerificationCodes, capturedResetCodes, cleanup } = createTempAuthService();
  try {
    // Reject mismatched password confirmation on registration
    const mismatchReg = await service.registerUser({
      fullName: 'Adama Watt',
      email: 'adama@nexus-gateway.test',
      password: 'Password2026!',
      confirmPassword: 'DifferentPassword2026!',
    });
    assert.equal(mismatchReg.ok, false);
    if (!mismatchReg.ok) assert.equal(mismatchReg.code, 'PASSWORD_MISMATCH');

    // 1. Register user A (defaults to role='client', emailVerified=false)
    const regA = await service.registerUser(
      {
        fullName: 'Adama Watt',
        email: 'adama@nexus-gateway.test',
        organization: 'NEXUS',
        password: 'Password2026!',
        confirmPassword: 'Password2026!',
      },
      { ipHint: '10.0.0.1' }
    );
    assert.equal(regA.ok, true);
    if (!regA.ok) return;
    assert.equal(regA.user.role, 'client');
    assert.equal(regA.user.emailVerified, false);
    assert.equal('verificationPreviewCode' in regA, false);
    const adamaOtp = capturedVerificationCodes['adama@nexus-gateway.test'];
    assert.ok(adamaOtp && /^\d{6}$/.test(adamaOtp));

    // Reject duplicate email
    const dup = await service.registerUser(
      {
        fullName: 'Duplicate User',
        email: 'ADAMA@nexus-gateway.test',
        password: 'Password2026!',
      },
      { ipHint: '10.0.0.1' }
    );
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.status, 409);

    // Reject login before email verification
    const unverifiedLogin = await service.authenticateUser(
      { email: 'adama@nexus-gateway.test', password: 'Password2026!' },
      { ipHint: '10.0.0.1', userAgent: 'Mozilla/5.0 Chrome/120 Windows' }
    );
    assert.equal(unverifiedLogin.ok, false);
    if (!unverifiedLogin.ok) assert.equal(unverifiedLogin.code, 'EMAIL_NOT_VERIFIED');

    // Verify email with wrong code -> fails
    const badVerify = await service.verifyEmail(
      { email: 'adama@nexus-gateway.test', code: '000000' },
      { ipHint: '10.0.0.1' }
    );
    assert.equal(badVerify.ok, false);

    // Verify email with real code -> succeeds + creates session Device 1
    const okVerify = await service.verifyEmail(
      { email: 'adama@nexus-gateway.test', code: adamaOtp },
      { ipHint: '10.0.0.1', userAgent: 'Mozilla/5.0 Chrome/120 Windows' }
    );
    assert.equal(okVerify.ok, true);
    if (!okVerify.ok) return;
    assert.equal(okVerify.user.emailVerified, true);

    // Reject nonexistent account cleanly with 401
    const unknownLogin = await service.authenticateUser(
      { email: 'does-not-exist@nexus-gateway.test', password: 'Password2026!' },
      { ipHint: '10.0.0.5' }
    );
    assert.equal(unknownLogin.ok, false);
    if (!unknownLogin.ok) {
      assert.equal(unknownLogin.status, 401);
      assert.equal(unknownLogin.code, 'INVALID_CREDENTIALS');
    }

    // 2. Login from Device 2 (mobile iOS Safari) with Remember Me enabled (30d TTL vs 12h default)
    const device2Login = await service.authenticateUser(
      { email: 'adama@nexus-gateway.test', password: 'Password2026!', rememberMe: true },
      { ipHint: '10.0.0.2', userAgent: 'Mozilla/5.0 iPhone Safari/605' }
    );
    assert.equal(device2Login.ok, true);
    if (!device2Login.ok) return;
    assert.equal(device2Login.rememberMe, true);
    assert.equal(device2Login.ttlSeconds, 60 * 60 * 24 * 30);

    // Profile update authorized on own account
    const profileUpd = await service.updateOwnProfile(okVerify.user.id, {
      fullName: 'Adama Watt',
      organization: 'NEXUS Enterprise',
    });
    assert.equal(profileUpd.ok, true);
    if (profileUpd.ok) assert.equal(profileUpd.user.organization, 'NEXUS Enterprise');

    // 7. Multi-device: both Device 1 and Device 2 appear active
    const sessions = await service.listUserSessions(okVerify.user.id, okVerify.sessionId);
    assert.equal(sessions.length, 2);
    assert.ok(sessions.some((s) => s.deviceLabel.includes('Chrome') && s.isCurrent));
    assert.ok(sessions.some((s) => s.deviceLabel.includes('Safari') && !s.isCurrent));

    // Revoke Device 2 remotely from Device 1
    const revokeRes = await service.revokeUserSessionById(okVerify.user.id, device2Login.sessionId);
    assert.equal(revokeRes.ok, true);
    assert.equal(await service.getAuthenticatedSession(device2Login.sessionToken), null);
    assert.ok((await service.getAuthenticatedSession(okVerify.sessionToken)) !== null);

    // 4. Logout Device 1 revokes token
    await service.revokeSessionByToken(okVerify.sessionToken);
    assert.equal(await service.getAuthenticatedSession(okVerify.sessionToken), null);

    // 3. Reject wrong password + verify brute-force protection locks after > 5 failures
    for (let i = 0; i < 5; i += 1) {
      const bad = await service.authenticateUser(
        { email: 'adama@nexus-gateway.test', password: 'WrongPassword1!' },
        { ipHint: '10.0.0.9' }
      );
      assert.equal(bad.ok, false);
      if (!bad.ok) assert.equal(bad.status, 401);
    }
    const locked = await service.authenticateUser(
      { email: 'adama@nexus-gateway.test', password: 'Password2026!' },
      { ipHint: '10.0.0.9' }
    );
    assert.equal(locked.ok, false);
    if (!locked.ok) {
      assert.equal(locked.status, 429);
      assert.equal(locked.code, 'RATE_LIMITED');
    }

    // 5. Password reset clears lockouts, revokes sessions, rejects old pw, accepts new pw
    const resendForSession = await service.resendVerificationCode('adama@nexus-gateway.test', {
      ipHint: '10.0.0.3',
    });
    assert.equal(resendForSession.ok, true);
    const freshSession = await service.verifyEmail(
      { email: 'adama@nexus-gateway.test', code: capturedVerificationCodes['adama@nexus-gateway.test'] },
      { ipHint: '10.0.0.3' }
    );
    assert.equal(freshSession.ok, true);
    if (!freshSession.ok) return;

    const resetReq = await service.requestPasswordReset('adama@nexus-gateway.test', {
      ipHint: '10.0.0.3',
    });
    assert.equal(resetReq.ok, true);
    if (!resetReq.ok) return;
    assert.equal('resetPreviewCode' in resetReq, false);
    const resetOtp = capturedResetCodes['adama@nexus-gateway.test'];
    assert.ok(resetOtp && /^\d{6}$/.test(resetOtp));

    const resetDone = await service.resetPassword(
      {
        email: 'adama@nexus-gateway.test',
        code: resetOtp,
        newPassword: 'NewSecurePassword99!',
      },
      { ipHint: '10.0.0.3' }
    );
    assert.equal(resetDone.ok, true);

    // Old session revoked after password reset
    assert.equal(await service.getAuthenticatedSession(freshSession.sessionToken), null);

    // Old password rejected
    const oldPwTry = await service.authenticateUser(
      { email: 'adama@nexus-gateway.test', password: 'Password2026!' },
      { ipHint: '10.0.0.3' }
    );
    assert.equal(oldPwTry.ok, false);

    // New password succeeds
    const newPwTry = await service.authenticateUser(
      { email: 'adama@nexus-gateway.test', password: 'NewSecurePassword99!' },
      { ipHint: '10.0.0.3' }
    );
    assert.equal(newPwTry.ok, true);
  } finally {
    cleanup();
  }
});

test('6 & Admin RBAC: Isolates workspaces between clients and restricts admin management/suspension', async () => {
  const { service, capturedVerificationCodes, cleanup } = createTempAuthService();
  try {
    const regOwner = await service.registerUser({
      fullName: 'Adama Watt',
      email: 'owner@nexus.test',
      organization: 'NEXUS',
      password: 'OwnerPassword123!',
    });
    assert.equal(regOwner.ok, true);
    if (!regOwner.ok) return;
    await service.verifyEmail({
      email: 'owner@nexus.test',
      code: capturedVerificationCodes['owner@nexus.test'],
    });

    const regClientB = await service.registerUser({
      fullName: 'Client Beta',
      email: 'beta@client.test',
      organization: 'BetaCorp',
      password: 'ClientPassword123!',
    });
    assert.equal(regClientB.ok, true);
    if (!regClientB.ok) return;
    const clientBSession = await service.verifyEmail({
      email: 'beta@client.test',
      code: capturedVerificationCodes['beta@client.test'],
    });
    assert.equal(clientBSession.ok, true);
    if (!clientBSession.ok) return;

    // 6. Workspace data strictly isolated between Owner (A) and Client Beta (B)
    const wsOwner = (await service.getWorkspace(regOwner.user.id))!;
    const savedOwnerRes = await service.saveWorkspace(regOwner.user.id, {
      ...wsOwner,
      agents: [
        {
          id: 'NX-AGT-001',
          name: 'Owner Confidential Agent',
          purpose: 'Exclusive to Owner workspace',
          category: 'Security & Compliance',
          status: 'enabled',
          createdAt: '2026-11-27T10:00:00.000Z',
        },
      ],
      approvals: [
        {
          requestId: 'NX-REQ-002',
          agentId: 'NX-AGT-001',
          agentName: 'Owner Confidential Agent',
          requestedAction: 'Request simulated transfer',
          category: 'financial_transaction',
          amount: 1200,
          description: 'Pending vendor simulation',
          reasonEn: 'Approval required',
          reasonFr: 'Validation requise',
          triggeredRule: 'RULE_2',
          createdAt: '2026-11-28T10:05:00.000Z',
          status: 'pending',
        },
      ],
      auditLogs: [
        {
          id: 'NX-LOG-001',
          requestId: 'NX-REQ-001',
          agentId: 'NX-AGT-001',
          agentName: 'Owner Confidential Agent',
          requestedAction: 'Read compliance summary',
          category: 'read_reporting',
          amount: 0,
          decision: 'ALLOW',
          triggeredRule: 'RULE_4',
          ruleLabel: 'Rule 4',
          explanationEn: 'Allowed',
          explanationFr: 'Autorisé',
          timestamp: '2026-11-28T10:00:00.000Z',
          eventType: 'simulation',
        },
      ],
    });
    assert.equal(savedOwnerRes.ok, true);

    const ownerSqlRecords = await service.getRelationalGovernanceRecords(regOwner.user.id);
    assert.equal(ownerSqlRecords.hasPolicyRow, true);
    assert.equal(ownerSqlRecords.agentsCount, 1);
    assert.equal(ownerSqlRecords.approvalsCount, 1);
    assert.equal(ownerSqlRecords.auditLogsCount, 1);

    const wsBeta = (await service.getWorkspace(regClientB.user.id))!;
    assert.equal(wsBeta.agents.length, 0);

    // Default user cannot access admin endpoints (403)
    const nonAdminList = await service.listAdminUsers(regClientB.user.id);
    assert.equal(nonAdminList.ok, false);
    if (!nonAdminList.ok) assert.equal(nonAdminList.status, 403);

    const nonAdminAudit = await service.listAuthorizedAdminAuditLogs(regClientB.user.id);
    assert.equal(nonAdminAudit.ok, false);
    if (!nonAdminAudit.ok) assert.equal(nonAdminAudit.status, 403);

    const nonAdminAccessMut = await service.updateUserAccessByAdmin(
      regClientB.user.id,
      regClientB.user.id,
      { role: 'admin' }
    );
    assert.equal(nonAdminAccessMut.ok, false);
    if (!nonAdminAccessMut.ok) assert.equal(nonAdminAccessMut.status, 403);

    // First-run owner claims admin once; subsequent user claim is rejected
    const claimOk = await service.claimAdminRole(regOwner.user.id);
    assert.equal(claimOk.ok, true);
    if (claimOk.ok) assert.equal(claimOk.user.role, 'admin');

    const hijackAttempt = await service.claimAdminRole(regClientB.user.id);
    assert.equal(hijackAttempt.ok, false);
    if (!hijackAttempt.ok) assert.equal(hijackAttempt.status, 403);

    // Admin lists users, updates granular permissions, inspects authorized audit logs & suspends Client Beta
    const listRes = await service.listAdminUsers(regOwner.user.id);
    assert.equal(listRes.ok, true);
    if (listRes.ok) {
      assert.equal(listRes.users.length, 2);
    }

    const permRes = await service.updateUserAccessByAdmin(regOwner.user.id, regClientB.user.id, {
      permissions: { canEditPolicies: false, canReviewApprovals: false },
    });
    assert.equal(permRes.ok, true);
    if (permRes.ok) {
      assert.equal(permRes.user.permissions.canEditPolicies, false);
      assert.equal(permRes.user.permissions.canManageAgents, true);
    }

    // Client Beta cannot mutate policies once canEditPolicies=false, but can still save personal settings
    const deniedPolicySave = await service.saveWorkspace(regClientB.user.id, {
      ...wsBeta,
      policy: {
        ...wsBeta.policy,
        maxTransactionAmount: 99000,
      },
    });
    assert.equal(deniedPolicySave.ok, false);
    if (!deniedPolicySave.ok) {
      assert.equal(deniedPolicySave.status, 403);
      assert.equal(deniedPolicySave.code, 'PERMISSION_DENIED');
    }

    const allowedSettingsSave = await service.saveWorkspace(regClientB.user.id, {
      ...wsBeta,
      settings: {
        ...wsBeta.settings,
        language: 'en',
        theme: 'light',
      },
    });
    assert.equal(allowedSettingsSave.ok, true);

    const selfDemote = await service.updateUserAccessByAdmin(regOwner.user.id, regOwner.user.id, {
      role: 'client',
    });
    assert.equal(selfDemote.ok, false);
    if (!selfDemote.ok) assert.equal(selfDemote.code, 'CANNOT_DEMOTE_SELF');

    const adminAudit = await service.listAuthorizedAdminAuditLogs(regOwner.user.id);
    assert.equal(adminAudit.ok, true);
    if (adminAudit.ok) {
      assert.equal(adminAudit.logs.length, 1);
      assert.equal(adminAudit.logs[0].requestId, 'NX-REQ-001');
    }

    const suspendRes = await service.updateUserStatusByAdmin(
      regOwner.user.id,
      regClientB.user.id,
      'suspended'
    );
    assert.equal(suspendRes.ok, true);

    // Suspended client active session immediately revoked and login blocked
    assert.equal(await service.getAuthenticatedSession(clientBSession.sessionToken), null);
    const suspendedLogin = await service.authenticateUser({
      email: 'beta@client.test',
      password: 'ClientPassword123!',
    });
    assert.equal(suspendedLogin.ok, false);
    if (!suspendedLogin.ok) assert.equal(suspendedLogin.code, 'ACCOUNT_SUSPENDED');
  } finally {
    cleanup();
  }
});

test('apiRequest explains HTML fallback instead of vague unreachable server error', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('<!doctype html><html><body>404 SPA</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  try {
    const res = await apiRequest('/api/auth/login', { method: 'POST', lang: 'fr' });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'NON_JSON_HTML_RESPONSE');
    assert.match(res.error ?? '', /HTML/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Brevo email provider sends transactional verification OTP via Brevo v3 SMTP API', async () => {
  assert.equal(resolveEmailProvider({ brevoApiKey: 'xkeysib-test-key' }), 'brevo');
  assert.equal(resolveEmailProvider({}), 'none');

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody = '';
  globalThis.fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedBody = String(init?.body ?? '');
    const hdrs = new Headers(init?.headers);
    hdrs.forEach((v, k) => {
      capturedHeaders[k.toLowerCase()] = v;
    });
    return new Response(JSON.stringify({ messageId: '<msg-brevo-1>' }), { status: 201 });
  };
  try {
    const hooks = createTransactionalEmailHooks({
      brevoApiKey: 'xkeysib-test-key',
      mailFrom: 'NEXUS Security <security@nexus.sn>',
    });
    assert.ok(hooks.sendVerificationEmail);
    const res = await hooks.sendVerificationEmail({
      to: 'client@entreprise.sn',
      fullName: 'Fatou Ndiaye',
      code: '482913',
      expiresMinutes: 30,
    });
    assert.equal(res.delivered, true);
    assert.equal(res.channel, 'brevo');
    assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(capturedHeaders['api-key'], 'xkeysib-test-key');
    assert.ok(capturedBody.includes('482913'));
    assert.ok(capturedBody.includes('client@entreprise.sn'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
