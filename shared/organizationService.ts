import { isValidEmail, randomHex, sha256Hex, type ServiceError, type SqlDatabase } from './authCore';
import type {
  OrganizationInvitationRecord,
  OrganizationMemberRecord,
  OrganizationRecord,
  OrgRole,
  PlanCode,
} from '../src/types/nexus';

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  sector: string;
  country: string;
  currency: string;
  owner_user_id: string;
  status: 'active' | 'suspended';
  plan_code: PlanCode;
  my_role?: OrgRole;
  members_count?: number;
  created_at: string;
  updated_at: string;
}

interface MemberRow {
  id: string;
  organization_id: string;
  user_id: string;
  full_name: string;
  email: string;
  role: OrgRole;
  status: 'active' | 'suspended';
  created_at: string;
  updated_at: string;
}

interface InvitationRow {
  id: string;
  organization_id: string;
  email: string;
  role: Exclude<OrgRole, 'owner'>;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  created_at: string;
}

export type OrgActionPermission =
  | 'org:manage'
  | 'team:invite'
  | 'team:manage'
  | 'policy:edit'
  | 'agent:manage'
  | 'action:execute'
  | 'approval:review'
  | 'integration:manage'
  | 'apikey:manage'
  | 'audit:read';

const ORG_ROLE_PERMISSIONS: Record<OrgRole, readonly OrgActionPermission[]> = {
  owner: [
    'org:manage',
    'team:invite',
    'team:manage',
    'policy:edit',
    'agent:manage',
    'action:execute',
    'approval:review',
    'integration:manage',
    'apikey:manage',
    'audit:read',
  ],
  admin: [
    'org:manage',
    'team:invite',
    'team:manage',
    'policy:edit',
    'agent:manage',
    'action:execute',
    'approval:review',
    'integration:manage',
    'apikey:manage',
    'audit:read',
  ],
  security_officer: ['policy:edit', 'approval:review', 'audit:read', 'action:execute'],
  operator: ['agent:manage', 'action:execute', 'integration:manage', 'audit:read'],
  viewer: ['audit:read'],
};

export function hasOrgPermission(role: OrgRole, perm: OrgActionPermission): boolean {
  return ORG_ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'nexus-org'}-${randomHex(2)}`;
}

function mapOrgRow(r: OrgRow): OrganizationRecord {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    sector: r.sector,
    country: r.country,
    currency: r.currency,
    ownerUserId: r.owner_user_id,
    status: r.status,
    planCode: r.plan_code,
    myRole: r.my_role,
    membersCount: r.members_count !== undefined ? Number(r.members_count) : undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class NexusOrganizationService {
  private readonly db: SqlDatabase;
  private readonly allowPreviewTokens: boolean;

  constructor(db: SqlDatabase, options: { allowPreviewTokens?: boolean } = {}) {
    this.db = db;
    this.allowPreviewTokens = Boolean(options.allowPreviewTokens);
  }

  async requireMembership(
    organizationId: string,
    userId: string,
    requiredPerm?: OrgActionPermission
  ): Promise<{ ok: true; org: OrganizationRecord; role: OrgRole } | ServiceError> {
    const org = await this.db.get<OrgRow>('SELECT * FROM organizations WHERE id = ?', [organizationId]);
    if (!org) {
      return { ok: false, status: 404, code: 'ORG_NOT_FOUND', error: 'Organisation introuvable.' };
    }
    if (org.status === 'suspended') {
      return {
        ok: false,
        status: 403,
        code: 'ORG_SUSPENDED',
        error: 'Cette organisation est actuellement suspendue.',
      };
    }

    const member = await this.db.get<{ role: OrgRole; status: 'active' | 'suspended' }>(
      `SELECT role, status FROM organization_members WHERE organization_id = ? AND user_id = ?`,
      [organizationId, userId]
    );
    if (!member || member.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_ORG_ACCESS',
        error: 'Accès refusé : vous n’êtes pas membre actif de cette organisation.',
      };
    }

    if (requiredPerm && !hasOrgPermission(member.role, requiredPerm)) {
      return {
        ok: false,
        status: 403,
        code: 'ORG_PERMISSION_DENIED',
        error: `Rôle « ${member.role} » insuffisant pour cette action (${requiredPerm}).`,
      };
    }

    return { ok: true, org: mapOrgRow({ ...org, my_role: member.role }), role: member.role };
  }

  async createOrganization(
    userId: string,
    input: { name: string; sector?: string; country?: string; currency?: string }
  ): Promise<{ ok: true; organization: OrganizationRecord } | ServiceError> {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 120) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_ORG_NAME',
        error: 'Le nom de l’entreprise doit contenir entre 2 et 120 caractères.',
      };
    }

    const sector = (input.sector ?? 'technology').trim().slice(0, 60) || 'technology';
    const country = (input.country ?? 'SN').trim().toUpperCase().slice(0, 8) || 'SN';
    const currency = (input.currency ?? 'XOF').trim().toUpperCase().slice(0, 8) || 'XOF';
    const orgId = genId('NX-ORG');
    const memberId = genId('NX-MEM');
    const nowIso = new Date().toISOString();

    await this.db.run(
      `INSERT INTO organizations (id, name, slug, sector, country, currency, owner_user_id, status, plan_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 'STARTER', ?, ?)`,
      [orgId, name, slugify(name), sector, country, currency, userId, nowIso, nowIso]
    );

    await this.db.run(
      `INSERT INTO organization_members (id, organization_id, user_id, role, status, invited_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', 'active', ?, ?, ?)`,
      [memberId, orgId, userId, userId, nowIso, nowIso]
    );

    const row = await this.db.get<OrgRow>('SELECT * FROM organizations WHERE id = ?', [orgId]);
    return { ok: true, organization: mapOrgRow({ ...row!, my_role: 'owner', members_count: 1 }) };
  }

  async listUserOrganizations(userId: string): Promise<OrganizationRecord[]> {
    const rows = await this.db.all<OrgRow>(
      `SELECT o.*, m.role AS my_role,
              (SELECT COUNT(*) FROM organization_members m2 WHERE m2.organization_id = o.id AND m2.status = 'active') AS members_count
       FROM organizations o
       INNER JOIN organization_members m ON m.organization_id = o.id
       WHERE m.user_id = ? AND m.status = 'active'
       ORDER BY o.created_at DESC`,
      [userId]
    );
    return rows.map(mapOrgRow);
  }

  async listMembersAndInvitations(
    organizationId: string,
    userId: string
  ): Promise<
    | {
        ok: true;
        organization: OrganizationRecord;
        members: OrganizationMemberRecord[];
        invitations: OrganizationInvitationRecord[];
      }
    | ServiceError
  > {
    const check = await this.requireMembership(organizationId, userId, 'audit:read');
    if (!check.ok) return check;

    const memberRows = await this.db.all<MemberRow>(
      `SELECT m.id, m.organization_id, m.user_id, u.full_name, u.email, m.role, m.status, m.created_at, m.updated_at
       FROM organization_members m
       INNER JOIN users u ON u.id = m.user_id
       WHERE m.organization_id = ?
       ORDER BY m.created_at ASC`,
      [organizationId]
    );

    const invRows = await this.db.all<InvitationRow>(
      `SELECT id, organization_id, email, role, status, expires_at, created_at
       FROM organization_invitations
       WHERE organization_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [organizationId]
    );

    return {
      ok: true,
      organization: check.org,
      members: memberRows.map((m) => ({
        id: m.id,
        organizationId: m.organization_id,
        userId: m.user_id,
        fullName: m.full_name,
        email: m.email,
        role: m.role,
        status: m.status,
        createdAt: m.created_at,
        updatedAt: m.updated_at,
      })),
      invitations: invRows.map((i) => ({
        id: i.id,
        organizationId: i.organization_id,
        email: i.email,
        role: i.role,
        status: i.status,
        expiresAt: i.expires_at,
        createdAt: i.created_at,
      })),
    };
  }

  async inviteMember(
    organizationId: string,
    actorUserId: string,
    input: { email: string; role: Exclude<OrgRole, 'owner'> }
  ): Promise<{ ok: true; invitation: OrganizationInvitationRecord } | ServiceError> {
    const check = await this.requireMembership(organizationId, actorUserId, 'team:invite');
    if (!check.ok) return check;

    const email = input.email.trim().toLowerCase();
    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_EMAIL',
        error: 'Adresse e-mail d’invitation invalide.',
      };
    }
    const validRoles: Array<Exclude<OrgRole, 'owner'>> = [
      'admin',
      'security_officer',
      'operator',
      'viewer',
    ];
    if (!validRoles.includes(input.role)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_ROLE',
        error: 'Rôle organisationnel non reconnu.',
      };
    }

    const existingMember = await this.db.get<{ id: string }>(
      `SELECT m.id FROM organization_members m
       INNER JOIN users u ON u.id = m.user_id
       WHERE m.organization_id = ? AND u.email = ? AND m.status = 'active'`,
      [organizationId, email]
    );
    if (existingMember) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_MEMBER',
        error: 'Cet utilisateur fait déjà partie de l’organisation.',
      };
    }

    const rawToken = `nxinv_${randomHex(20)}`;
    const tokenHash = await sha256Hex(rawToken);
    const invId = genId('NX-INVIT');
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();

    await this.db.run(
      `INSERT INTO organization_invitations (
         id, organization_id, email, role, token_hash, invited_by_user_id, status, expires_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [invId, organizationId, email, input.role, tokenHash, actorUserId, expiresAt, nowIso]
    );

    return {
      ok: true,
      invitation: {
        id: invId,
        organizationId,
        email,
        role: input.role,
        status: 'pending',
        expiresAt,
        createdAt: nowIso,
        ...(this.allowPreviewTokens ? { previewToken: rawToken } : {}),
      },
    };
  }

  async acceptInvitation(
    userId: string,
    userEmail: string,
    rawToken: string
  ): Promise<{ ok: true; organizationId: string; role: OrgRole } | ServiceError> {
    const token = rawToken.trim();
    if (!token) {
      return { ok: false, status: 400, code: 'INVALID_INVITATION', error: 'Jeton d’invitation requis.' };
    }
    const tokenHash = await sha256Hex(token);
    const inv = await this.db.get<InvitationRow & { token_hash: string }>(
      `SELECT * FROM organization_invitations WHERE token_hash = ?`,
      [tokenHash]
    );
    if (!inv || inv.status !== 'pending' || Date.parse(inv.expires_at) < Date.now()) {
      return {
        ok: false,
        status: 400,
        code: 'INVITATION_INVALID_OR_EXPIRED',
        error: 'Invitation invalide, déjà utilisée ou expirée.',
      };
    }
    if (inv.email.toLowerCase() !== userEmail.trim().toLowerCase()) {
      return {
        ok: false,
        status: 403,
        code: 'INVITATION_EMAIL_MISMATCH',
        error: 'Cette invitation est destinée à une autre adresse e-mail.',
      };
    }

    const nowIso = new Date().toISOString();
    const memberId = genId('NX-MEM');
    await this.db.run(
      `INSERT INTO organization_members (id, organization_id, user_id, role, status, invited_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
       ON CONFLICT(organization_id, user_id) DO UPDATE SET role = excluded.role, status = 'active', updated_at = excluded.updated_at`,
      [memberId, inv.organization_id, userId, inv.role, userId, nowIso, nowIso]
    );
    await this.db.run(
      `UPDATE organization_invitations SET status = 'accepted', accepted_at = ? WHERE id = ?`,
      [nowIso, inv.id]
    );

    return { ok: true, organizationId: inv.organization_id, role: inv.role };
  }

  async updateMemberRoleOrStatus(
    organizationId: string,
    actorUserId: string,
    targetUserId: string,
    input: { role?: OrgRole; status?: 'active' | 'suspended' }
  ): Promise<{ ok: true } | ServiceError> {
    const check = await this.requireMembership(organizationId, actorUserId, 'team:manage');
    if (!check.ok) return check;

    const target = await this.db.get<{ id: string; role: OrgRole; status: 'active' | 'suspended' }>(
      `SELECT id, role, status FROM organization_members WHERE organization_id = ? AND user_id = ?`,
      [organizationId, targetUserId]
    );
    if (!target) {
      return { ok: false, status: 404, code: 'MEMBER_NOT_FOUND', error: 'Membre introuvable.' };
    }
    if (target.role === 'owner' && (input.role && input.role !== 'owner' || input.status === 'suspended')) {
      return {
        ok: false,
        status: 403,
        code: 'OWNER_PROTECTED',
        error: 'Le rôle propriétaire de l’organisation ne peut pas être rétrogradé ni suspendu.',
      };
    }

    const nextRole = input.role ?? target.role;
    const nextStatus = input.status ?? target.status;
    await this.db.run(
      `UPDATE organization_members SET role = ?, status = ?, updated_at = ? WHERE id = ?`,
      [nextRole, nextStatus, new Date().toISOString(), target.id]
    );
    return { ok: true };
  }

  async listAllOrganizationsAdmin(adminUserId: string): Promise<{ ok: true; organizations: OrganizationRecord[] } | ServiceError> {
    const admin = await this.db.get<{ role: string; status: string }>(
      'SELECT role, status FROM users WHERE id = ?',
      [adminUserId]
    );
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      return { ok: false, status: 403, code: 'ADMIN_REQUIRED', error: 'Accès réservé au propriétaire NEXUS.' };
    }
    const rows = await this.db.all<OrgRow>(
      `SELECT o.*,
              (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id AND m.status = 'active') AS members_count
       FROM organizations o ORDER BY o.created_at DESC LIMIT 200`
    );
    return { ok: true, organizations: rows.map(mapOrgRow) };
  }
}
