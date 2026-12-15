import type { OrgRole, UserPermissions, UserRole } from '../src/types/nexus';
import type { Language } from './i18n';

export type RbacProfileKey = 'admin' | 'security_officer' | 'operator' | 'viewer';

export type RbacCapabilityCode =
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

export interface RbacProfileDefinition {
  key: RbacProfileKey;
  orgRole: Exclude<OrgRole, 'owner'>;
  userRole: UserRole;
  permissions: UserPermissions;
  capabilities: readonly RbacCapabilityCode[];
  labelFr: string;
  labelEn: string;
  summaryFr: string;
  summaryEn: string;
}

export const ENTERPRISE_RBAC_PROFILES: Record<RbacProfileKey, RbacProfileDefinition> = {
  admin: {
    key: 'admin',
    orgRole: 'admin',
    userRole: 'admin',
    permissions: {
      canManageAgents: true,
      canEditPolicies: true,
      canSimulate: true,
      canReviewApprovals: true,
    },
    capabilities: [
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
    labelFr: 'Administrateur',
    labelEn: 'Administrator',
    summaryFr:
      'Contrôle complet de la gouvernance, gestion des équipes, clés API, intégrations, facturation et administration plateforme.',
    summaryEn:
      'Full governance control across teams, agents, security policies, API keys, integrations, billing, and platform administration.',
  },
  security_officer: {
    key: 'security_officer',
    orgRole: 'security_officer',
    userRole: 'client',
    permissions: {
      canManageAgents: false,
      canEditPolicies: true,
      canSimulate: true,
      canReviewApprovals: true,
    },
    capabilities: ['policy:edit', 'approval:review', 'audit:read', 'action:execute'],
    labelFr: 'Responsable Sécurité (CISO)',
    labelEn: 'Security Officer',
    summaryFr:
      'Définit les politiques de sécurité, examine les demandes d’approbation humaine, exécute des tests de conformité et audite les journaux.',
    summaryEn:
      'Authors security policies, reviews human approval requests, simulates compliance rules, and inspects full audit logs.',
  },
  operator: {
    key: 'operator',
    orgRole: 'operator',
    userRole: 'client',
    permissions: {
      canManageAgents: true,
      canEditPolicies: false,
      canSimulate: true,
      canReviewApprovals: false,
    },
    capabilities: ['agent:manage', 'action:execute', 'integration:manage', 'audit:read'],
    labelFr: 'Opérateur IA',
    labelEn: 'AI Operator',
    summaryFr:
      'Déploie et pilote les agents IA et les intégrations autorisées dans le cadre des politiques fixées par la sécurité.',
    summaryEn:
      'Deploys and operates AI agents and approved integrations within boundaries enforced by security policies.',
  },
  viewer: {
    key: 'viewer',
    orgRole: 'viewer',
    userRole: 'client',
    permissions: {
      canManageAgents: false,
      canEditPolicies: false,
      canSimulate: false,
      canReviewApprovals: false,
    },
    capabilities: ['audit:read'],
    labelFr: 'Auditeur / Lecteur',
    labelEn: 'Auditor / Viewer',
    summaryFr:
      'Consultation en lecture seule des journaux d’audit, métriques de conformité et états opérationnels sans droit d’écriture.',
    summaryEn:
      'Read-only visibility into audit trails, compliance telemetry, and operational health with zero write permissions.',
  },
};

export const ENTERPRISE_RBAC_LIST: readonly RbacProfileDefinition[] = [
  ENTERPRISE_RBAC_PROFILES.admin,
  ENTERPRISE_RBAC_PROFILES.security_officer,
  ENTERPRISE_RBAC_PROFILES.operator,
  ENTERPRISE_RBAC_PROFILES.viewer,
];

export const RBAC_CAPABILITY_LABELS: Record<RbacCapabilityCode, { fr: string; en: string }> = {
  'org:manage': { fr: 'Organisation', en: 'Org Settings' },
  'team:invite': { fr: 'Invitations', en: 'Team Invites' },
  'team:manage': { fr: 'Rôles équipe', en: 'Team Roles' },
  'policy:edit': { fr: 'Politiques sécurité', en: 'Security Policies' },
  'agent:manage': { fr: 'Agents IA', en: 'AI Agents' },
  'action:execute': { fr: 'Passerelle / Tests', en: 'Gateway Execution' },
  'approval:review': { fr: 'Approbations HITL', en: 'Human Approvals' },
  'integration:manage': { fr: 'Intégrations', en: 'Integrations' },
  'apikey:manage': { fr: 'Clés API', en: 'API Keys' },
  'audit:read': { fr: 'Audit & Journaux', en: 'Audit & Logs' },
};

export function isValidRbacProfile(value: unknown): value is RbacProfileKey {
  return (
    value === 'admin' ||
    value === 'security_officer' ||
    value === 'operator' ||
    value === 'viewer'
  );
}

export function resolveRbacAccessPatch(profileKey: RbacProfileKey): {
  role: UserRole;
  permissions: UserPermissions;
} {
  const def = ENTERPRISE_RBAC_PROFILES[profileKey];
  return {
    role: def.userRole,
    permissions: { ...def.permissions },
  };
}

export function inferRbacProfileFromAccess(
  userRole: UserRole,
  permissions?: Partial<UserPermissions> | null
): RbacProfileKey | 'custom' {
  if (userRole === 'admin') {
    return 'admin';
  }
  const p: UserPermissions = {
    canManageAgents: permissions?.canManageAgents !== false,
    canEditPolicies: permissions?.canEditPolicies !== false,
    canSimulate: permissions?.canSimulate !== false,
    canReviewApprovals: permissions?.canReviewApprovals !== false,
  };

  for (const key of ['security_officer', 'operator', 'viewer'] as const) {
    const ref = ENTERPRISE_RBAC_PROFILES[key].permissions;
    if (
      p.canManageAgents === ref.canManageAgents &&
      p.canEditPolicies === ref.canEditPolicies &&
      p.canSimulate === ref.canSimulate &&
      p.canReviewApprovals === ref.canReviewApprovals
    ) {
      return key;
    }
  }
  return 'custom';
}

export function getRbacProfileLabel(
  profileKey: RbacProfileKey | 'custom',
  lang: Language | string = 'fr'
): string {
  const isFr = lang === 'fr';
  if (profileKey === 'custom') {
    return isFr ? 'Personnalisé' : 'Custom';
  }
  const def = ENTERPRISE_RBAC_PROFILES[profileKey];
  return isFr ? def.labelFr : def.labelEn;
}

export function formatOrgRoleLabel(role: OrgRole | string, lang: Language | string = 'fr'): string {
  const isFr = lang === 'fr';
  if (role === 'owner') {
    return isFr ? 'Propriétaire (Owner)' : 'Owner';
  }
  if (isValidRbacProfile(role)) {
    return getRbacProfileLabel(role, lang);
  }
  return role;
}
