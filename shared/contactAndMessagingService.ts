import { isValidEmail, type ServiceError, type SqlDatabase } from './authCore';
import { hashEmailNormalized } from './cryptoHelpers';
import type {
  ApprovedClientRecord,
  ContactRequestRecord,
  ContactRequestStatus,
  ConversationCategory,
  ConversationRecord,
  MessageAttachment,
  MessageRecord,
} from '../src/types/nexus';

interface ContactRequestRow {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  email_hash: string;
  company_name: string;
  sector: string;
  country: string;
  need_summary: string;
  estimated_agents: number;
  status: ContactRequestStatus;
  internal_notes: string;
  ip_hint: string;
  reviewed_by_user_id: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ApprovedClientRow {
  id: string;
  user_id: string;
  user_full_name?: string;
  user_email?: string;
  organization_id: string | null;
  contact_request_id: string | null;
  status: 'accepted' | 'paying' | 'suspended' | 'revoked';
  messaging_enabled: number;
  notes: string;
  approved_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

interface ConversationRow {
  id: string;
  client_user_id: string;
  client_full_name?: string;
  client_email?: string;
  organization_id: string | null;
  subject: string;
  category: ConversationCategory;
  status: 'open' | 'archived' | 'muted_by_owner';
  assigned_staff_user_id: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_user_id: string;
  sender_name?: string;
  sender_role: 'owner' | 'staff' | 'client';
  body: string;
  attachments_json: string;
  is_internal_forward: number;
  read_by_owner: number;
  read_by_client: number;
  created_at: string;
}

function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

function safeAttachments(raw: unknown): MessageAttachment[] {
  if (!Array.isArray(raw)) return [];
  const allowedMimes = new Set([
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/json',
    'image/png',
    'image/jpeg',
    'image/webp',
  ]);
  const out: MessageAttachment[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = String(rec.name ?? '').trim().slice(0, 120);
    const mimeType = String(rec.mimeType ?? 'application/octet-stream').trim();
    const sizeBytes = Math.max(0, Math.min(2_000_000, Number(rec.sizeBytes ?? 0)));
    const contentPreview =
      typeof rec.contentPreview === 'string' ? rec.contentPreview.slice(0, 64_000) : undefined;
    if (!name || !allowedMimes.has(mimeType)) continue;
    out.push({ name, mimeType, sizeBytes, ...(contentPreview ? { contentPreview } : {}) });
  }
  return out;
}

function mapContactRow(r: ContactRequestRow): ContactRequestRecord {
  return {
    id: r.id,
    userId: r.user_id,
    fullName: r.full_name,
    email: r.email,
    companyName: r.company_name,
    sector: r.sector,
    country: r.country,
    needSummary: r.need_summary,
    estimatedAgents: Number(r.estimated_agents ?? 1),
    status: r.status,
    internalNotes: r.internal_notes,
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapApprovedClientRow(r: ApprovedClientRow): ApprovedClientRecord {
  return {
    id: r.id,
    userId: r.user_id,
    userFullName: r.user_full_name,
    userEmail: r.user_email,
    organizationId: r.organization_id,
    contactRequestId: r.contact_request_id,
    status: r.status,
    messagingEnabled: Boolean(r.messaging_enabled),
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapConversationRow(r: ConversationRow): ConversationRecord {
  return {
    id: r.id,
    clientUserId: r.client_user_id,
    clientFullName: r.client_full_name,
    clientEmail: r.client_email,
    organizationId: r.organization_id,
    subject: r.subject,
    category: r.category,
    status: r.status,
    assignedStaffUserId: r.assigned_staff_user_id,
    lastMessageAt: r.last_message_at,
    createdAt: r.created_at,
  };
}

function mapMessageRow(r: MessageRow): MessageRecord {
  let attachments: MessageAttachment[] = [];
  try {
    const parsed = JSON.parse(r.attachments_json);
    if (Array.isArray(parsed)) attachments = parsed;
  } catch {
    attachments = [];
  }
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderUserId: r.sender_user_id,
    senderName: r.sender_name,
    senderRole: r.sender_role,
    body: r.body,
    attachments,
    isInternalForward: Boolean(r.is_internal_forward),
    readByOwner: Boolean(r.read_by_owner),
    readByClient: Boolean(r.read_by_client),
    createdAt: r.created_at,
  };
}

export class NexusContactAndMessagingService {
  private readonly db: SqlDatabase;
  private readonly onNewContactAlert?: (req: ContactRequestRecord) => Promise<void>;

  constructor(
    db: SqlDatabase,
    options: { onNewContactAlert?: (req: ContactRequestRecord) => Promise<void> } = {}
  ) {
    this.db = db;
    this.onNewContactAlert = options.onNewContactAlert;
  }

  private async verifyOwner(userId: string): Promise<ServiceError | null> {
    const row = await this.db.get<{ role: string; status: string }>(
      'SELECT role, status FROM users WHERE id = ?',
      [userId]
    );
    if (!row || row.role !== 'admin' || row.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'OWNER_ONLY',
        error: 'Modération réservée au propriétaire NEXUS.',
      };
    }
    return null;
  }

  async submitContactRequest(input: {
    userId?: string | null;
    fullName: string;
    email: string;
    companyName: string;
    sector: string;
    country: string;
    needSummary: string;
    estimatedAgents?: number;
    ipHint?: string;
  }): Promise<{ ok: true; contactRequest: ContactRequestRecord } | ServiceError> {
    const now = Date.now();
    const bucket = `contact:${input.ipHint || 'unknown'}`;
    const rl = await this.db.get<{ attempts: number; window_start_ms: number }>(
      'SELECT attempts, window_start_ms FROM rate_limits WHERE bucket_key = ?',
      [bucket]
    );
    if (rl && now - rl.window_start_ms < 30 * 60_000 && rl.attempts >= 5) {
      return {
        ok: false,
        status: 429,
        code: 'CONTACT_RATE_LIMITED',
        error: 'Trop de demandes envoyées récemment. Veuillez patienter avant de soumettre une nouvelle demande.',
      };
    }
    await this.db.run(
      `INSERT INTO rate_limits (bucket_key, attempts, window_start_ms, blocked_until_ms)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(bucket_key) DO UPDATE SET
         attempts = CASE WHEN ? - window_start_ms < 1800000 THEN attempts + 1 ELSE 1 END,
         window_start_ms = CASE WHEN ? - window_start_ms < 1800000 THEN window_start_ms ELSE ? END`,
      [bucket, now, now, now, now]
    );

    const fullName = input.fullName.trim();
    const email = input.email.trim().toLowerCase();
    const companyName = input.companyName.trim();
    const sector = input.sector.trim() || 'technology';
    const country = input.country.trim().toUpperCase() || 'SN';
    const needSummary = input.needSummary.trim();
    const estimatedAgents = Math.max(1, Math.min(1000, Math.floor(Number(input.estimatedAgents ?? 1))));

    if (fullName.length < 2 || !isValidEmail(email) || companyName.length < 2 || needSummary.length < 15) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_CONTACT_INPUT',
        error: 'Veuillez renseigner votre nom, e-mail professionnel, entreprise et besoin détaillé (min 15 caractères).',
      };
    }

    const emailHash = await hashEmailNormalized(email);
    const blocked = await this.db.get<{ email_hash: string }>(
      'SELECT email_hash FROM blocked_contact_identities WHERE email_hash = ?',
      [emailHash]
    );
    if (blocked) {
      return {
        ok: false,
        status: 403,
        code: 'CONTACT_BLOCKED',
        error: 'Cette identité n’est pas autorisée à soumettre une nouvelle demande de contact.',
      };
    }

    // Also block bypass if user already has a revoked client decision
    const linkedUser = await this.db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
    const effectiveUserId = input.userId ?? linkedUser?.id ?? null;
    if (effectiveUserId) {
      const revoked = await this.db.get<{ status: string }>(
        `SELECT status FROM approved_clients WHERE user_id = ?`,
        [effectiveUserId]
      );
      if (revoked && revoked.status === 'revoked') {
        return {
          ok: false,
          status: 403,
          code: 'CONTACT_REVOKED',
          error: 'Votre accès au canal de contact direct a été révoqué par le propriétaire.',
        };
      }
    }

    const id = genId('NX-CNT');
    const nowIso = new Date(now).toISOString();
    await this.db.run(
      `INSERT INTO contact_requests (
         id, user_id, full_name, email, email_hash, company_name, sector, country,
         need_summary, estimated_agents, status, internal_notes, ip_hint, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '', ?, ?, ?)`,
      [
        id,
        effectiveUserId,
        fullName,
        email,
        emailHash,
        companyName,
        sector,
        country,
        needSummary,
        estimatedAgents,
        (input.ipHint ?? '').slice(0, 64),
        nowIso,
        nowIso,
      ]
    );

    const created = mapContactRow((await this.db.get<ContactRequestRow>('SELECT * FROM contact_requests WHERE id = ?', [id]))!);
    if (this.onNewContactAlert) {
      await this.onNewContactAlert(created);
    }
    return { ok: true, contactRequest: created };
  }

  async getClientMessagingAccess(userId: string, userEmail: string): Promise<{
    canMessage: boolean;
    approvalStatus: 'none' | 'accepted' | 'paying' | 'suspended' | 'revoked';
    messagingEnabled: boolean;
    latestRequest: ContactRequestRecord | null;
    reasonFr: string;
    reasonEn: string;
  }> {
    const emailHash = await hashEmailNormalized(userEmail);
    const reqRow = await this.db.get<ContactRequestRow>(
      `SELECT * FROM contact_requests WHERE user_id = ? OR email_hash = ? ORDER BY created_at DESC LIMIT 1`,
      [userId, emailHash]
    );
    const approvedRow = await this.db.get<ApprovedClientRow>(
      `SELECT * FROM approved_clients WHERE user_id = ?`,
      [userId]
    );

    // Check active paid subscription too — paying SaaS clients with accepted contact or active subscription
    if (!approvedRow) {
      return {
        canMessage: false,
        approvalStatus: 'none',
        messagingEnabled: false,
        latestRequest: reqRow ? mapContactRow(reqRow) : null,
        reasonFr: 'Canal privé verrouillé : soumettez une demande de contact entreprise pour validation par la direction NEXUS.',
        reasonEn: 'Private channel locked: submit an enterprise contact request for NEXUS leadership approval.',
      };
    }

    const canMessage =
      (approvedRow.status === 'accepted' || approvedRow.status === 'paying') &&
      Boolean(approvedRow.messaging_enabled);

    return {
      canMessage,
      approvalStatus: approvedRow.status,
      messagingEnabled: Boolean(approvedRow.messaging_enabled),
      latestRequest: reqRow ? mapContactRow(reqRow) : null,
      reasonFr: canMessage
        ? 'Accès messagerie approuvé par le propriétaire NEXUS.'
        : approvedRow.status === 'suspended'
          ? 'Accès messagerie temporairement suspendu par le propriétaire.'
          : approvedRow.status === 'revoked'
            ? 'Accès messagerie révoqué.'
            : 'Messagerie désactivée par la modération NEXUS.',
      reasonEn: canMessage
        ? 'Messaging access approved by NEXUS owner.'
        : 'Private messaging is disabled or suspended by NEXUS moderation.',
    };
  }

  async listClientConversations(userId: string): Promise<Array<{ conversation: ConversationRecord; messages: MessageRecord[] }>> {
    const convRows = await this.db.all<ConversationRow>(
      `SELECT * FROM conversations WHERE client_user_id = ? ORDER BY last_message_at DESC`,
      [userId]
    );
    const out: Array<{ conversation: ConversationRecord; messages: MessageRecord[] }> = [];
    for (const c of convRows) {
      const msgRows = await this.db.all<MessageRow>(
        `SELECT m.*, u.full_name AS sender_name
         FROM messages m LEFT JOIN users u ON u.id = m.sender_user_id
         WHERE m.conversation_id = ? AND m.is_internal_forward = 0
         ORDER BY m.created_at ASC`,
        [c.id]
      );
      out.push({ conversation: mapConversationRow(c), messages: msgRows.map(mapMessageRow) });
    }
    return out;
  }

  async createClientConversation(
    userId: string,
    userEmail: string,
    input: { subject: string; body: string; organizationId?: string | null; attachments?: unknown }
  ): Promise<{ ok: true; conversation: ConversationRecord; message: MessageRecord } | ServiceError> {
    const access = await this.getClientMessagingAccess(userId, userEmail);
    if (!access.canMessage) {
      return { ok: false, status: 403, code: 'MESSAGING_APPROVAL_REQUIRED', error: access.reasonFr };
    }

    const subject = input.subject.trim();
    const body = input.body.trim();
    if (subject.length < 3 || subject.length > 140 || body.length < 2 || body.length > 4000) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_MESSAGE_INPUT',
        error: 'Objet (min 3 car.) et message (min 2 car.) obligatoires.',
      };
    }

    const convId = genId('NX-CNV');
    const msgId = genId('NX-MSG');
    const nowIso = new Date().toISOString();
    const category: ConversationCategory = access.approvalStatus === 'paying' ? 'paying' : 'accepted';
    const attachments = safeAttachments(input.attachments);

    await this.db.run(
      `INSERT INTO conversations (
         id, client_user_id, organization_id, subject, category, status, last_message_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      [convId, userId, input.organizationId ?? null, subject, category, nowIso, nowIso, nowIso]
    );
    await this.db.run(
      `INSERT INTO messages (
         id, conversation_id, sender_user_id, sender_role, body, attachments_json,
         is_internal_forward, read_by_owner, read_by_client, created_at
       ) VALUES (?, ?, ?, 'client', ?, ?, 0, 0, 1, ?)`,
      [msgId, convId, userId, body, JSON.stringify(attachments), nowIso]
    );

    const conv = await this.db.get<ConversationRow>('SELECT * FROM conversations WHERE id = ?', [convId]);
    const msg = await this.db.get<MessageRow>('SELECT * FROM messages WHERE id = ?', [msgId]);
    return { ok: true, conversation: mapConversationRow(conv!), message: mapMessageRow(msg!) };
  }

  async sendClientMessage(
    userId: string,
    userEmail: string,
    conversationId: string,
    input: { body: string; attachments?: unknown }
  ): Promise<{ ok: true; message: MessageRecord } | ServiceError> {
    const access = await this.getClientMessagingAccess(userId, userEmail);
    if (!access.canMessage) {
      return { ok: false, status: 403, code: 'MESSAGING_APPROVAL_REQUIRED', error: access.reasonFr };
    }

    const conv = await this.db.get<ConversationRow>(
      `SELECT * FROM conversations WHERE id = ? AND client_user_id = ?`,
      [conversationId, userId]
    );
    if (!conv) {
      return { ok: false, status: 404, code: 'CONVERSATION_NOT_FOUND', error: 'Conversation introuvable.' };
    }
    if (conv.status === 'muted_by_owner') {
      return {
        ok: false,
        status: 403,
        code: 'CONVERSATION_MUTED',
        error: 'Cette conversation a été mise en sourdine par le propriétaire NEXUS.',
      };
    }
    if (conv.status === 'archived') {
      return {
        ok: false,
        status: 409,
        code: 'CONVERSATION_ARCHIVED',
        error: 'Cette conversation est archivée.',
      };
    }

    const body = input.body.trim();
    if (body.length < 1 || body.length > 4000) {
      return { ok: false, status: 400, code: 'INVALID_MESSAGE_BODY', error: 'Le message ne peut pas être vide.' };
    }

    const msgId = genId('NX-MSG');
    const nowIso = new Date().toISOString();
    const attachments = safeAttachments(input.attachments);

    await this.db.run(
      `INSERT INTO messages (
         id, conversation_id, sender_user_id, sender_role, body, attachments_json,
         is_internal_forward, read_by_owner, read_by_client, created_at
       ) VALUES (?, ?, ?, 'client', ?, ?, 0, 0, 1, ?)`,
      [msgId, conversationId, userId, body, JSON.stringify(attachments), nowIso]
    );
    await this.db.run(`UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?`, [
      nowIso,
      nowIso,
      conversationId,
    ]);

    const msg = await this.db.get<MessageRow>('SELECT * FROM messages WHERE id = ?', [msgId]);
    return { ok: true, message: mapMessageRow(msg!) };
  }

  // ==================== OWNER MODERATION & INBOX ====================

  async listOwnerContactRequests(
    ownerUserId: string,
    statusFilter?: ContactRequestStatus | 'ALL'
  ): Promise<{ ok: true; requests: ContactRequestRecord[] } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const rows =
      statusFilter && statusFilter !== 'ALL'
        ? await this.db.all<ContactRequestRow>(
            `SELECT * FROM contact_requests WHERE status = ? ORDER BY created_at DESC LIMIT 200`,
            [statusFilter]
          )
        : await this.db.all<ContactRequestRow>(
            `SELECT * FROM contact_requests ORDER BY created_at DESC LIMIT 200`
          );
    return { ok: true, requests: rows.map(mapContactRow) };
  }

  async reviewContactRequest(
    ownerUserId: string,
    requestId: string,
    input: { status: ContactRequestStatus; internalNotes?: string; messagingEnabled?: boolean }
  ): Promise<{ ok: true; contactRequest: ContactRequestRecord } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const validStatuses: ContactRequestStatus[] = [
      'new',
      'reviewing',
      'accepted',
      'refused',
      'suspended',
      'blocked',
    ];
    if (!validStatuses.includes(input.status)) {
      return { ok: false, status: 400, code: 'INVALID_CONTACT_STATUS', error: 'Statut de demande invalide.' };
    }

    const reqRow = await this.db.get<ContactRequestRow>('SELECT * FROM contact_requests WHERE id = ?', [requestId]);
    if (!reqRow) {
      return { ok: false, status: 404, code: 'CONTACT_NOT_FOUND', error: 'Demande de contact introuvable.' };
    }

    const nowIso = new Date().toISOString();
    const notes = input.internalNotes !== undefined ? input.internalNotes.slice(0, 1000) : reqRow.internal_notes;

    await this.db.run(
      `UPDATE contact_requests
       SET status = ?, internal_notes = ?, reviewed_by_user_id = ?, reviewed_at = ?, updated_at = ?
       WHERE id = ?`,
      [input.status, notes, ownerUserId, nowIso, nowIso, requestId]
    );

    const linkedUser = reqRow.user_id
      ? { id: reqRow.user_id }
      : await this.db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [reqRow.email.toLowerCase()]);

    if (input.status === 'blocked') {
      await this.db.run(
        `INSERT INTO blocked_contact_identities (email_hash, reason, blocked_by_user_id, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(email_hash) DO UPDATE SET reason = excluded.reason, blocked_by_user_id = excluded.blocked_by_user_id`,
        [reqRow.email_hash, notes || 'Bloqué par modération propriétaire', ownerUserId, nowIso]
      );
    } else if (input.status === 'accepted') {
      await this.db.run('DELETE FROM blocked_contact_identities WHERE email_hash = ?', [reqRow.email_hash]);
    }

    if (linkedUser) {
      if (input.status === 'accepted') {
        await this.db.run(
          `INSERT INTO approved_clients (
             id, user_id, contact_request_id, status, messaging_enabled, notes, approved_by_user_id, created_at, updated_at
           ) VALUES (?, ?, ?, 'accepted', ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             contact_request_id = excluded.contact_request_id,
             status = 'accepted',
             messaging_enabled = excluded.messaging_enabled,
             notes = excluded.notes,
             approved_by_user_id = excluded.approved_by_user_id,
             updated_at = excluded.updated_at`,
          [
            genId('NX-APC'),
            linkedUser.id,
            reqRow.id,
            input.messagingEnabled === false ? 0 : 1,
            notes,
            ownerUserId,
            nowIso,
            nowIso,
          ]
        );
        await this.db.run(`UPDATE conversations SET category = 'accepted', updated_at = ? WHERE client_user_id = ?`, [
          nowIso,
          linkedUser.id,
        ]);
      } else if (input.status === 'suspended' || input.status === 'refused' || input.status === 'blocked') {
        const nextClientStatus = input.status === 'suspended' ? 'suspended' : 'revoked';
        const nextCat: ConversationCategory = input.status === 'suspended' ? 'suspended' : 'refused';
        await this.db.run(
          `INSERT INTO approved_clients (
             id, user_id, contact_request_id, status, messaging_enabled, notes, approved_by_user_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             status = excluded.status,
             messaging_enabled = 0,
             notes = excluded.notes,
             updated_at = excluded.updated_at`,
          [genId('NX-APC'), linkedUser.id, reqRow.id, nextClientStatus, notes, ownerUserId, nowIso, nowIso]
        );
        await this.db.run(`UPDATE conversations SET category = ?, updated_at = ? WHERE client_user_id = ?`, [
          nextCat,
          nowIso,
          linkedUser.id,
        ]);
      }
    }

    const updated = await this.db.get<ContactRequestRow>('SELECT * FROM contact_requests WHERE id = ?', [requestId]);
    return { ok: true, contactRequest: mapContactRow(updated!) };
  }

  async listApprovedClients(ownerUserId: string): Promise<{ ok: true; clients: ApprovedClientRecord[] } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const rows = await this.db.all<ApprovedClientRow>(
      `SELECT ac.*, u.full_name AS user_full_name, u.email AS user_email
       FROM approved_clients ac
       INNER JOIN users u ON u.id = ac.user_id
       ORDER BY ac.updated_at DESC`
    );
    return { ok: true, clients: rows.map(mapApprovedClientRow) };
  }

  async setApprovedClientAccess(
    ownerUserId: string,
    targetUserId: string,
    input: { status?: 'accepted' | 'paying' | 'suspended' | 'revoked'; messagingEnabled?: boolean; notes?: string }
  ): Promise<{ ok: true; client: ApprovedClientRecord } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const nowIso = new Date().toISOString();
    const existing = await this.db.get<ApprovedClientRow>(
      `SELECT * FROM approved_clients WHERE user_id = ?`,
      [targetUserId]
    );
    const nextStatus = input.status ?? existing?.status ?? 'accepted';
    const nextEnabled =
      input.messagingEnabled !== undefined
        ? input.messagingEnabled
          ? 1
          : 0
        : nextStatus === 'suspended' || nextStatus === 'revoked'
          ? 0
          : existing?.messaging_enabled ?? 1;

    await this.db.run(
      `INSERT INTO approved_clients (
         id, user_id, status, messaging_enabled, notes, approved_by_user_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         status = excluded.status,
         messaging_enabled = excluded.messaging_enabled,
         notes = COALESCE(NULLIF(excluded.notes, ''), approved_clients.notes),
         updated_at = excluded.updated_at`,
      [
        genId('NX-APC'),
        targetUserId,
        nextStatus,
        nextEnabled,
        input.notes ?? existing?.notes ?? '',
        ownerUserId,
        nowIso,
        nowIso,
      ]
    );

    const row = await this.db.get<ApprovedClientRow>(
      `SELECT ac.*, u.full_name AS user_full_name, u.email AS user_email
       FROM approved_clients ac INNER JOIN users u ON u.id = ac.user_id
       WHERE ac.user_id = ?`,
      [targetUserId]
    );
    return { ok: true, client: mapApprovedClientRow(row!) };
  }

  async listOwnerConversations(
    ownerUserId: string,
    filters: { category?: ConversationCategory | 'ALL'; status?: 'open' | 'archived' | 'muted_by_owner' | 'ALL' } = {}
  ): Promise<{ ok: true; conversations: ConversationRecord[] } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const conds: string[] = [];
    const params: unknown[] = [];
    if (filters.category && filters.category !== 'ALL') {
      conds.push('c.category = ?');
      params.push(filters.category);
    }
    if (filters.status && filters.status !== 'ALL') {
      conds.push('c.status = ?');
      params.push(filters.status);
    }
    const whereClause = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = await this.db.all<ConversationRow>(
      `SELECT c.*, u.full_name AS client_full_name, u.email AS client_email
       FROM conversations c
       INNER JOIN users u ON u.id = c.client_user_id
       ${whereClause}
       ORDER BY c.last_message_at DESC LIMIT 200`,
      params
    );
    return { ok: true, conversations: rows.map(mapConversationRow) };
  }

  async getOwnerConversationMessages(
    ownerUserId: string,
    conversationId: string
  ): Promise<{ ok: true; conversation: ConversationRecord; messages: MessageRecord[] } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const conv = await this.db.get<ConversationRow>(
      `SELECT c.*, u.full_name AS client_full_name, u.email AS client_email
       FROM conversations c INNER JOIN users u ON u.id = c.client_user_id
       WHERE c.id = ?`,
      [conversationId]
    );
    if (!conv) {
      return { ok: false, status: 404, code: 'CONVERSATION_NOT_FOUND', error: 'Conversation introuvable.' };
    }

    await this.db.run(
      `UPDATE messages SET read_by_owner = 1 WHERE conversation_id = ? AND read_by_owner = 0`,
      [conversationId]
    );
    const msgs = await this.db.all<MessageRow>(
      `SELECT m.*, u.full_name AS sender_name
       FROM messages m LEFT JOIN users u ON u.id = m.sender_user_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC`,
      [conversationId]
    );
    return { ok: true, conversation: mapConversationRow(conv), messages: msgs.map(mapMessageRow) };
  }

  async replyAsOwner(
    ownerUserId: string,
    conversationId: string,
    input: { body: string; attachments?: unknown; isInternalForward?: boolean; assignedStaffUserId?: string }
  ): Promise<{ ok: true; message: MessageRecord } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const conv = await this.db.get<ConversationRow>('SELECT * FROM conversations WHERE id = ?', [conversationId]);
    if (!conv) {
      return { ok: false, status: 404, code: 'CONVERSATION_NOT_FOUND', error: 'Conversation introuvable.' };
    }

    const body = input.body.trim();
    if (body.length < 1 || body.length > 4000) {
      return { ok: false, status: 400, code: 'INVALID_MESSAGE_BODY', error: 'Le message ne peut pas être vide.' };
    }

    const msgId = genId('NX-MSG');
    const nowIso = new Date().toISOString();
    const attachments = safeAttachments(input.attachments);
    const isForward = Boolean(input.isInternalForward);

    await this.db.run(
      `INSERT INTO messages (
         id, conversation_id, sender_user_id, sender_role, body, attachments_json,
         is_internal_forward, read_by_owner, read_by_client, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        msgId,
        conversationId,
        ownerUserId,
        isForward ? 'staff' : 'owner',
        body,
        JSON.stringify(attachments),
        isForward ? 1 : 0,
        isForward ? 1 : 0,
        nowIso,
      ]
    );

    if (input.assignedStaffUserId) {
      await this.db.run(
        `UPDATE conversations SET assigned_staff_user_id = ?, last_message_at = ?, updated_at = ? WHERE id = ?`,
        [input.assignedStaffUserId, nowIso, nowIso, conversationId]
      );
    } else {
      await this.db.run(`UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?`, [
        nowIso,
        nowIso,
        conversationId,
      ]);
    }

    const msg = await this.db.get<MessageRow>('SELECT * FROM messages WHERE id = ?', [msgId]);
    return { ok: true, message: mapMessageRow(msg!) };
  }

  async updateConversationStatus(
    ownerUserId: string,
    conversationId: string,
    input: { status?: 'open' | 'archived' | 'muted_by_owner'; category?: ConversationCategory }
  ): Promise<{ ok: true; conversation: ConversationRecord } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const conv = await this.db.get<ConversationRow>('SELECT * FROM conversations WHERE id = ?', [conversationId]);
    if (!conv) {
      return { ok: false, status: 404, code: 'CONVERSATION_NOT_FOUND', error: 'Conversation introuvable.' };
    }

    const nextStatus = input.status ?? conv.status;
    const nextCat = input.category ?? conv.category;
    await this.db.run(`UPDATE conversations SET status = ?, category = ?, updated_at = ? WHERE id = ?`, [
      nextStatus,
      nextCat,
      new Date().toISOString(),
      conversationId,
    ]);

    const updated = await this.db.get<ConversationRow>(
      `SELECT c.*, u.full_name AS client_full_name, u.email AS client_email
       FROM conversations c INNER JOIN users u ON u.id = c.client_user_id WHERE c.id = ?`,
      [conversationId]
    );
    return { ok: true, conversation: mapConversationRow(updated!) };
  }
}
