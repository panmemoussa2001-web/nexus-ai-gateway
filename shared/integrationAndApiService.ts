import { randomHex, sha256Hex, type ServiceError, type SqlDatabase } from './authCore';
import {
  decryptSecret,
  encryptSecret,
  maskApiSecret,
  signPayloadHmacSha256,
  validateSafeHttpsUrl,
} from './cryptoHelpers';
import type { FetchLike } from './waveService';
import type {
  ApiKeyRecord,
  ApiKeyScope,
  IntegrationCategory,
  IntegrationLogRecord,
  IntegrationRecord,
} from '../src/types/nexus';

interface IntegrationRow {
  id: string;
  organization_id: string | null;
  user_id: string;
  name: string;
  category: IntegrationCategory;
  provider_label: string;
  base_url: string;
  auth_type: 'bearer' | 'api_key_header' | 'hmac_webhook' | 'none';
  encrypted_secret: string | null;
  masked_secret: string;
  webhook_signing_secret_encrypted: string | null;
  status: 'active' | 'disabled' | 'error';
  rate_limit_per_min: number;
  last_tested_at: string | null;
  last_test_status: string | null;
  last_test_detail: string | null;
  created_at: string;
  updated_at: string;
}

interface IntegrationLogRow {
  id: string;
  integration_id: string;
  action_request_id: string | null;
  direction: 'outbound' | 'test' | 'webhook_inbound';
  target_url: string;
  http_status: number | null;
  success: number;
  latency_ms: number;
  detail: string;
  created_at: string;
}

interface ApiKeyRow {
  id: string;
  organization_id: string | null;
  user_id: string;
  agent_id?: string | null;
  agent_name?: string | null;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes_json: string;
  rate_limit_per_min: number;
  status: 'active' | 'revoked';
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

const VALID_INTEGRATION_CATEGORIES: IntegrationCategory[] = [
  'crm',
  'email',
  'ecommerce',
  'accounting',
  'orders',
  'payments',
  'productivity',
  'internal_app',
  'custom_api',
];

const ALL_API_SCOPES: ApiKeyScope[] = [
  'agents:read',
  'agents:write',
  'actions:execute',
  'approvals:read',
  'approvals:write',
  'audit:read',
  'integrations:read',
  'integrations:write',
];

function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

function mapIntegrationRow(r: IntegrationRow): IntegrationRecord {
  return {
    id: r.id,
    organizationId: r.organization_id,
    userId: r.user_id,
    name: r.name,
    category: r.category,
    providerLabel: r.provider_label,
    baseUrl: r.base_url,
    authType: r.auth_type,
    maskedSecret: r.masked_secret,
    status: r.status,
    rateLimitPerMin: Number(r.rate_limit_per_min ?? 60),
    lastTestedAt: r.last_tested_at,
    lastTestStatus: r.last_test_status,
    lastTestDetail: r.last_test_detail,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapApiKeyRow(r: ApiKeyRow): ApiKeyRecord {
  let scopes: ApiKeyScope[] = [];
  try {
    const parsed = JSON.parse(r.scopes_json);
    if (Array.isArray(parsed)) scopes = parsed.filter((s): s is ApiKeyScope => ALL_API_SCOPES.includes(s));
  } catch {
    scopes = [];
  }
  return {
    id: r.id,
    organizationId: r.organization_id,
    userId: r.user_id,
    agentId: r.agent_id ?? null,
    agentName: r.agent_name ?? null,
    name: r.name,
    keyPrefix: r.key_prefix,
    scopes,
    rateLimitPerMin: Number(r.rate_limit_per_min ?? 60),
    status: r.status,
    lastUsedAt: r.last_used_at,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
  };
}

export class NexusIntegrationAndApiService {
  private readonly db: SqlDatabase;
  private readonly sessionSecret: string;
  private readonly fetchFn: FetchLike;

  constructor(
    db: SqlDatabase,
    options: { sessionSecret: string; fetchFn?: FetchLike }
  ) {
    this.db = db;
    this.sessionSecret = options.sessionSecret;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private async checkBucketRateLimit(bucketKey: string, limitPerMin: number): Promise<boolean> {
    const now = Date.now();
    const row = await this.db.get<{ attempts: number; window_start_ms: number }>(
      `SELECT attempts, window_start_ms FROM rate_limits WHERE bucket_key = ?`,
      [bucketKey]
    );
    if (!row || now - row.window_start_ms > 60_000) {
      await this.db.run(
        `INSERT INTO rate_limits (bucket_key, attempts, window_start_ms, blocked_until_ms)
         VALUES (?, 1, ?, 0)
         ON CONFLICT(bucket_key) DO UPDATE SET attempts = 1, window_start_ms = ?, blocked_until_ms = 0`,
        [bucketKey, now, now]
      );
      return true;
    }
    if (row.attempts >= limitPerMin) {
      return false;
    }
    await this.db.run(`UPDATE rate_limits SET attempts = attempts + 1 WHERE bucket_key = ?`, [bucketKey]);
    return true;
  }

  async createIntegration(
    userId: string,
    input: {
      organizationId?: string | null;
      name: string;
      category: IntegrationCategory;
      providerLabel?: string;
      baseUrl: string;
      authType?: 'bearer' | 'api_key_header' | 'hmac_webhook' | 'none';
      apiSecret?: string;
      rateLimitPerMin?: number;
    }
  ): Promise<{ ok: true; integration: IntegrationRecord; webhookSigningSecret: string } | ServiceError> {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 100) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INTEGRATION_NAME',
        error: 'Le nom de l’intégration doit contenir entre 2 et 100 caractères.',
      };
    }

    const category: IntegrationCategory = VALID_INTEGRATION_CATEGORIES.includes(input.category)
      ? input.category
      : 'custom_api';

    const urlCheck = validateSafeHttpsUrl(input.baseUrl);
    if (!urlCheck.ok) {
      return { ok: false, status: 400, code: 'UNSAFE_CONNECTOR_URL', error: urlCheck.error };
    }

    const authType =
      input.authType && ['bearer', 'api_key_header', 'hmac_webhook', 'none'].includes(input.authType)
        ? input.authType
        : 'bearer';
    const rawSecret = (input.apiSecret ?? '').trim();
    if ((authType === 'bearer' || authType === 'api_key_header') && rawSecret.length < 4) {
      return {
        ok: false,
        status: 400,
        code: 'CONNECTOR_SECRET_REQUIRED',
        error: 'Une clé API ou un jeton d’authentification (min 4 caractères) est requis pour ce mode.',
      };
    }

    const encryptedSecret = rawSecret ? await encryptSecret(rawSecret, this.sessionSecret) : null;
    const maskedSecret = rawSecret ? maskApiSecret(rawSecret) : 'Non requis';
    const webhookSigningSecret = `nxwh_${randomHex(20)}`;
    const encryptedWebhookSecret = await encryptSecret(webhookSigningSecret, this.sessionSecret);
    const rateLimit = Math.max(5, Math.min(600, Math.floor(Number(input.rateLimitPerMin ?? 60))));
    const id = genId('NX-INT');
    const nowIso = new Date().toISOString();

    await this.db.run(
      `INSERT INTO integrations (
         id, organization_id, user_id, name, category, provider_label, base_url, auth_type,
         encrypted_secret, masked_secret, webhook_signing_secret_encrypted,
         status, rate_limit_per_min, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [
        id,
        input.organizationId ?? null,
        userId,
        name,
        category,
        (input.providerLabel ?? category).trim().slice(0, 60),
        urlCheck.normalizedUrl,
        authType,
        encryptedSecret,
        maskedSecret,
        encryptedWebhookSecret,
        rateLimit,
        nowIso,
        nowIso,
      ]
    );

    const row = await this.db.get<IntegrationRow>('SELECT * FROM integrations WHERE id = ?', [id]);
    return { ok: true, integration: mapIntegrationRow(row!), webhookSigningSecret };
  }

  async listIntegrations(userId: string, organizationId?: string | null): Promise<IntegrationRecord[]> {
    const rows = organizationId
      ? await this.db.all<IntegrationRow>(
          `SELECT * FROM integrations WHERE user_id = ? AND (organization_id = ? OR organization_id IS NULL) ORDER BY created_at DESC`,
          [userId, organizationId]
        )
      : await this.db.all<IntegrationRow>(
          `SELECT * FROM integrations WHERE user_id = ? ORDER BY created_at DESC`,
          [userId]
        );
    return rows.map(mapIntegrationRow);
  }

  async updateIntegration(
    userId: string,
    integrationId: string,
    input: {
      name?: string;
      baseUrl?: string;
      status?: 'active' | 'disabled';
      apiSecret?: string;
      rotateWebhookSecret?: boolean;
      rateLimitPerMin?: number;
    }
  ): Promise<{ ok: true; integration: IntegrationRecord; rotatedWebhookSecret?: string } | ServiceError> {
    const existing = await this.db.get<IntegrationRow>(
      `SELECT * FROM integrations WHERE id = ? AND user_id = ?`,
      [integrationId, userId]
    );
    if (!existing) {
      return { ok: false, status: 404, code: 'INTEGRATION_NOT_FOUND', error: 'Intégration introuvable.' };
    }

    let nextUrl = existing.base_url;
    if (input.baseUrl !== undefined) {
      const check = validateSafeHttpsUrl(input.baseUrl);
      if (!check.ok) return { ok: false, status: 400, code: 'UNSAFE_CONNECTOR_URL', error: check.error };
      nextUrl = check.normalizedUrl;
    }

    let nextEncSecret = existing.encrypted_secret;
    let nextMaskedSecret = existing.masked_secret;
    if (input.apiSecret && input.apiSecret.trim().length >= 4) {
      nextEncSecret = await encryptSecret(input.apiSecret.trim(), this.sessionSecret);
      nextMaskedSecret = maskApiSecret(input.apiSecret.trim());
    }

    let nextWhEnc = existing.webhook_signing_secret_encrypted;
    let rotatedWebhookSecret: string | undefined;
    if (input.rotateWebhookSecret) {
      rotatedWebhookSecret = `nxwh_${randomHex(20)}`;
      nextWhEnc = await encryptSecret(rotatedWebhookSecret, this.sessionSecret);
    }

    const nextName = input.name?.trim() || existing.name;
    const nextStatus = input.status ?? existing.status;
    const nextRate =
      input.rateLimitPerMin !== undefined
        ? Math.max(5, Math.min(600, Math.floor(Number(input.rateLimitPerMin))))
        : existing.rate_limit_per_min;

    await this.db.run(
      `UPDATE integrations
       SET name = ?, base_url = ?, encrypted_secret = ?, masked_secret = ?,
           webhook_signing_secret_encrypted = ?, status = ?, rate_limit_per_min = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextName,
        nextUrl,
        nextEncSecret,
        nextMaskedSecret,
        nextWhEnc,
        nextStatus,
        nextRate,
        new Date().toISOString(),
        integrationId,
        userId,
      ]
    );

    const updated = await this.db.get<IntegrationRow>('SELECT * FROM integrations WHERE id = ?', [integrationId]);
    return {
      ok: true,
      integration: mapIntegrationRow(updated!),
      ...(rotatedWebhookSecret ? { rotatedWebhookSecret } : {}),
    };
  }

  async deleteIntegration(userId: string, integrationId: string): Promise<{ ok: true } | ServiceError> {
    const res = await this.db.run(`DELETE FROM integrations WHERE id = ? AND user_id = ?`, [
      integrationId,
      userId,
    ]);
    if (res.changes === 0) {
      return { ok: false, status: 404, code: 'INTEGRATION_NOT_FOUND', error: 'Intégration introuvable.' };
    }
    return { ok: true };
  }

  async dispatchSignedRequest(params: {
    userId: string;
    integrationId: string;
    direction: 'outbound' | 'test';
    actionRequestId: string | null;
    payload: Record<string, unknown>;
  }): Promise<{ ok: boolean; httpStatus: number | null; detail: string; latencyMs: number }> {
    const row = await this.db.get<IntegrationRow>(
      `SELECT * FROM integrations WHERE id = ? AND user_id = ?`,
      [params.integrationId, params.userId]
    );
    if (!row) {
      return { ok: false, httpStatus: null, detail: 'Connecteur introuvable.', latencyMs: 0 };
    }
    if (row.status !== 'active') {
      return {
        ok: false,
        httpStatus: null,
        detail: `Connecteur désactivé ou en erreur (statut: ${row.status}).`,
        latencyMs: 0,
      };
    }

    const urlCheck = validateSafeHttpsUrl(row.base_url);
    if (!urlCheck.ok) {
      return { ok: false, httpStatus: null, detail: urlCheck.error, latencyMs: 0 };
    }

    const allowedRate = await this.checkBucketRateLimit(
      `connector:${row.id}`,
      Math.max(1, Number(row.rate_limit_per_min || 60))
    );
    if (!allowedRate) {
      return {
        ok: false,
        httpStatus: 429,
        detail: `Limite de débit connecteur atteinte (${row.rate_limit_per_min}/min).`,
        latencyMs: 0,
      };
    }

    const rawSecret = await decryptSecret(row.encrypted_secret, this.sessionSecret);
    const webhookSecret =
      (await decryptSecret(row.webhook_signing_secret_encrypted, this.sessionSecret)) ||
      this.sessionSecret;
    const rawBody = JSON.stringify(params.payload);
    const tsSec = String(Math.floor(Date.now() / 1000));
    const sigHeader = await signPayloadHmacSha256(webhookSecret, tsSec, rawBody);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'NEXUS-AI-GATEWAY/2.0',
      'X-Nexus-Signature': sigHeader,
      'X-Nexus-Integration-Id': row.id,
    };
    if (row.auth_type === 'bearer' && rawSecret) {
      headers.Authorization = `Bearer ${rawSecret}`;
    } else if (row.auth_type === 'api_key_header' && rawSecret) {
      headers['X-API-Key'] = rawSecret;
    }

    const start = Date.now();
    let httpStatus: number | null = null;
    let success = false;
    let detail = '';

    try {
      const response = await this.fetchFn(urlCheck.normalizedUrl, {
        method: 'POST',
        headers,
        body: rawBody,
      });
      httpStatus = response.status;
      success = response.ok;
      detail = response.ok
        ? `Exécution HTTPS réussie (HTTP ${response.status}).`
        : `Le connecteur distant a répondu HTTP ${response.status}.`;
    } catch (err) {
      detail = `Échec réseau vers le connecteur : ${err instanceof Error ? err.message : 'connexion impossible'}`;
      success = false;
    }

    const latencyMs = Math.max(0, Date.now() - start);
    const nowIso = new Date().toISOString();
    await this.db.run(
      `INSERT INTO integration_logs (
         id, integration_id, organization_id, action_request_id, direction, target_url,
         http_status, success, latency_ms, detail, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        genId('NX-ILOG'),
        row.id,
        row.organization_id,
        params.actionRequestId,
        params.direction,
        urlCheck.normalizedUrl,
        httpStatus,
        success ? 1 : 0,
        latencyMs,
        detail,
        nowIso,
      ]
    );

    if (params.direction === 'test') {
      await this.db.run(
        `UPDATE integrations
         SET last_tested_at = ?, last_test_status = ?, last_test_detail = ?, updated_at = ?
         WHERE id = ?`,
        [nowIso, success ? 'ok' : 'failed', detail, nowIso, row.id]
      );
    }

    return { ok: success, httpStatus, detail, latencyMs };
  }

  async testIntegration(
    userId: string,
    integrationId: string
  ): Promise<
    | { ok: true; connected: boolean; httpStatus: number | null; detail: string; latencyMs: number; integration: IntegrationRecord }
    | ServiceError
  > {
    const existing = await this.db.get<IntegrationRow>(
      `SELECT * FROM integrations WHERE id = ? AND user_id = ?`,
      [integrationId, userId]
    );
    if (!existing) {
      return { ok: false, status: 404, code: 'INTEGRATION_NOT_FOUND', error: 'Intégration introuvable.' };
    }

    const res = await this.dispatchSignedRequest({
      userId,
      integrationId,
      direction: 'test',
      actionRequestId: null,
      payload: {
        event: 'nexus.integration.health_ping',
        integrationId,
        timestamp: new Date().toISOString(),
      },
    });

    const refreshed = await this.db.get<IntegrationRow>('SELECT * FROM integrations WHERE id = ?', [
      integrationId,
    ]);
    return {
      ok: true,
      connected: res.ok,
      httpStatus: res.httpStatus,
      detail: res.detail,
      latencyMs: res.latencyMs,
      integration: mapIntegrationRow(refreshed!),
    };
  }

  async listIntegrationLogs(userId: string, integrationId?: string): Promise<IntegrationLogRecord[]> {
    const rows = integrationId
      ? await this.db.all<IntegrationLogRow>(
          `SELECT l.* FROM integration_logs l
           INNER JOIN integrations i ON i.id = l.integration_id
           WHERE i.user_id = ? AND l.integration_id = ?
           ORDER BY l.created_at DESC LIMIT 50`,
          [userId, integrationId]
        )
      : await this.db.all<IntegrationLogRow>(
          `SELECT l.* FROM integration_logs l
           INNER JOIN integrations i ON i.id = l.integration_id
           WHERE i.user_id = ?
           ORDER BY l.created_at DESC LIMIT 50`,
          [userId]
        );
    return rows.map((l) => ({
      id: l.id,
      integrationId: l.integration_id,
      actionRequestId: l.action_request_id,
      direction: l.direction,
      targetUrl: l.target_url,
      httpStatus: l.http_status,
      success: Boolean(l.success),
      latencyMs: Number(l.latency_ms),
      detail: l.detail,
      createdAt: l.created_at,
    }));
  }

  // ==================== PUBLIC API V1 KEYS ====================

  private async hasApiKeyAgentColumn(): Promise<boolean> {
    try {
      const cols = await this.db.all<{ name: string }>('PRAGMA table_info(api_keys)');
      return cols.some((c) => c.name === 'agent_id');
    } catch {
      return false;
    }
  }

  async createApiKey(
    userId: string,
    input: {
      organizationId?: string | null;
      agentId?: string | null;
      name: string;
      scopes?: ApiKeyScope[];
      rateLimitPerMin?: number;
      expiresInDays?: number;
    }
  ): Promise<{ ok: true; apiKey: ApiKeyRecord; plaintextKey: string } | ServiceError> {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 80) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_API_KEY_NAME',
        error: 'Le nom de la clé API doit contenir entre 2 et 80 caractères.',
      };
    }

    const scopes =
      Array.isArray(input.scopes) && input.scopes.length > 0
        ? input.scopes.filter((s): s is ApiKeyScope => ALL_API_SCOPES.includes(s))
        : (['agents:read', 'actions:execute', 'approvals:read', 'audit:read'] as ApiKeyScope[]);
    if (scopes.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SCOPES',
        error: 'Sélectionnez au moins un scope valide pour cette clé API.',
      };
    }

    const cleanAgentId = input.agentId?.trim() || null;
    if (cleanAgentId) {
      const ownsSaasAgent = await this.db.get<{ id: string }>(
        `SELECT id FROM agents WHERE id = ? AND user_id = ? AND status <> 'deleted'`,
        [cleanAgentId, userId]
      );
      const ownsAiAgent = ownsSaasAgent
        ? ownsSaasAgent
        : await this.db.get<{ id: string }>(
            `SELECT id FROM ai_agents WHERE id = ? AND user_id = ?`,
            [cleanAgentId, userId]
          );
      if (!ownsAiAgent) {
        return {
          ok: false,
          status: 404,
          code: 'AGENT_NOT_FOUND',
          error: 'Agent IA introuvable pour cette clé API.',
        };
      }
    }

    const prefix = `nxk_live_${randomHex(4)}`;
    const secretPart = randomHex(24);
    const plaintextKey = `${prefix}_${secretPart}`;
    const keyHash = await sha256Hex(plaintextKey);
    const keyId = genId('NX-KEY');
    const rateLimit = Math.max(5, Math.min(1200, Math.floor(Number(input.rateLimitPerMin ?? 60))));
    const nowIso = new Date().toISOString();
    const expiresAt =
      input.expiresInDays && input.expiresInDays > 0
        ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString()
        : null;

    const supportsAgentCol = await this.hasApiKeyAgentColumn();
    if (supportsAgentCol) {
      await this.db.run(
        `INSERT INTO api_keys (
           id, organization_id, user_id, agent_id, name, key_prefix, key_hash, scopes_json,
           rate_limit_per_min, status, expires_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [
          keyId,
          input.organizationId ?? null,
          userId,
          cleanAgentId,
          name,
          prefix,
          keyHash,
          JSON.stringify(scopes),
          rateLimit,
          expiresAt,
          nowIso,
        ]
      );
    } else {
      await this.db.run(
        `INSERT INTO api_keys (
           id, organization_id, user_id, name, key_prefix, key_hash, scopes_json,
           rate_limit_per_min, status, expires_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [
          keyId,
          input.organizationId ?? null,
          userId,
          name,
          prefix,
          keyHash,
          JSON.stringify(scopes),
          rateLimit,
          expiresAt,
          nowIso,
        ]
      );
    }

    const keys = await this.listApiKeys(userId);
    const created = keys.find((k) => k.id === keyId);
    if (created) {
      return { ok: true, apiKey: created, plaintextKey };
    }
    const row = await this.db.get<ApiKeyRow>('SELECT * FROM api_keys WHERE id = ?', [keyId]);
    return { ok: true, apiKey: mapApiKeyRow(row!), plaintextKey };
  }

  async listApiKeys(userId: string, agentIdFilter?: string | null): Promise<ApiKeyRecord[]> {
    const supportsAgentCol = await this.hasApiKeyAgentColumn();
    const rows = supportsAgentCol
      ? await this.db.all<ApiKeyRow>(
          `SELECT k.*,
             COALESCE(
               (SELECT a.name FROM agents a WHERE a.id = k.agent_id AND a.user_id = k.user_id LIMIT 1),
               (SELECT aa.name FROM ai_agents aa WHERE aa.id = k.agent_id AND aa.user_id = k.user_id LIMIT 1)
             ) AS agent_name
           FROM api_keys k
           WHERE k.user_id = ?
             AND (? IS NULL OR k.agent_id = ?)
           ORDER BY k.created_at DESC`,
          [userId, agentIdFilter ?? null, agentIdFilter ?? null]
        )
      : await this.db.all<ApiKeyRow>(
          `SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC`,
          [userId]
        );
    return rows.map(mapApiKeyRow);
  }

  async revokeApiKey(userId: string, keyId: string): Promise<{ ok: true } | ServiceError> {
    const nowIso = new Date().toISOString();
    const res = await this.db.run(
      `UPDATE api_keys SET status = 'revoked', revoked_at = ? WHERE id = ? AND user_id = ? AND status = 'active'`,
      [nowIso, keyId, userId]
    );
    if (res.changes === 0) {
      return {
        ok: false,
        status: 404,
        code: 'API_KEY_NOT_FOUND',
        error: 'Clé API introuvable ou déjà révoquée.',
      };
    }
    return { ok: true };
  }

  async authenticateApiKey(
    rawKey: string | null | undefined,
    requiredScope: ApiKeyScope
  ): Promise<
    | { ok: true; key: ApiKeyRecord; userId: string; organizationId: string | null }
    | ServiceError
  > {
    if (!rawKey || !rawKey.trim().startsWith('nxk_live_')) {
      return {
        ok: false,
        status: 401,
        code: 'API_KEY_REQUIRED',
        error: 'Clé API NEXUS v1 requise (en-tête X-Nexus-Api-Key ou Authorization: Bearer nxk_live_...).',
      };
    }

    const keyHash = await sha256Hex(rawKey.trim());
    const row = await this.db.get<ApiKeyRow>('SELECT * FROM api_keys WHERE key_hash = ?', [keyHash]);
    if (!row || row.status !== 'active') {
      return { ok: false, status: 401, code: 'INVALID_API_KEY', error: 'Clé API invalide ou révoquée.' };
    }
    if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
      return { ok: false, status: 401, code: 'API_KEY_EXPIRED', error: 'Clé API expirée.' };
    }

    const userRow = await this.db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', [
      row.user_id,
    ]);
    if (!userRow || userRow.status !== 'active') {
      return { ok: false, status: 403, code: 'ACCOUNT_SUSPENDED', error: 'Compte propriétaire suspendu.' };
    }

    const mapped = mapApiKeyRow(row);
    if (!mapped.scopes.includes(requiredScope)) {
      return {
        ok: false,
        status: 403,
        code: 'INSUFFICIENT_API_SCOPE',
        error: `Cette clé API ne possède pas le scope requis (${requiredScope}).`,
      };
    }

    const withinLimit = await this.checkBucketRateLimit(
      `apikey:${row.id}`,
      Math.max(1, mapped.rateLimitPerMin)
    );
    if (!withinLimit) {
      return {
        ok: false,
        status: 429,
        code: 'API_RATE_LIMITED',
        error: `Limite de débit de la clé API atteinte (${mapped.rateLimitPerMin} req/min).`,
      };
    }

    await this.db.run('UPDATE api_keys SET last_used_at = ? WHERE id = ?', [
      new Date().toISOString(),
      row.id,
    ]);

    return { ok: true, key: mapped, userId: row.user_id, organizationId: row.organization_id };
  }
}
