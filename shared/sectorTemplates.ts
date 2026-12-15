import type { ActionCategory, PolicyConfig } from '../src/types/nexus';

export type SectorId =
  | 'technology'
  | 'banking_insurance'
  | 'commerce'
  | 'industry'
  | 'healthcare'
  | 'education'
  | 'transport'
  | 'services'
  | 'international_org';

export interface SectorGovernanceTemplate {
  id: SectorId;
  labelFr: string;
  labelEn: string;
  summaryFr: string;
  summaryEn: string;
  complianceFocus: string;
  recommendedVersionNameFr: string;
  recommendedVersionNameEn: string;
  maxTransactionAmount: number;
  prohibitedCategories: ActionCategory[];
  approvalRequiredCategories: ActionCategory[];
  allowedCategories: ActionCategory[];
}

export const SECTOR_GOVERNANCE_TEMPLATES: SectorGovernanceTemplate[] = [
  {
    id: 'banking_insurance',
    labelFr: 'Banque & Assurance',
    labelEn: 'Banking & Insurance',
    summaryFr:
      'Contrôle financier strict : accès confidentiels et suppressions bloqués ; validation humaine obligatoire sur toute transaction et communication externe.',
    summaryEn:
      'Strict financial control: blocks confidential access and deletions; mandatory human review on all transactions and external communications.',
    complianceFocus: 'BCEAO / PCI-DSS / LCB-FT',
    recommendedVersionNameFr: 'Modèle Banque & Assurance (Strict)',
    recommendedVersionNameEn: 'Banking & Insurance Blueprint (Strict)',
    maxTransactionAmount: 100000,
    prohibitedCategories: ['data_deletion', 'confidential_access'],
    approvalRequiredCategories: ['financial_transaction', 'external_communication'],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
  {
    id: 'healthcare',
    labelFr: 'Santé & Établissements médicaux',
    labelEn: 'Healthcare',
    summaryFr:
      'Protection maximale des dossiers patients : blocage des suppressions et accès confidentiels, validation des échanges externes.',
    summaryEn:
      'Maximum patient-record protection: blocks data deletion and confidential access, reviews external messages.',
    complianceFocus: 'HIPAA / RGPD Santé',
    recommendedVersionNameFr: 'Modèle Santé & Secret Médical',
    recommendedVersionNameEn: 'Healthcare Privacy Blueprint',
    maxTransactionAmount: 50000,
    prohibitedCategories: ['data_deletion', 'confidential_access'],
    approvalRequiredCategories: ['financial_transaction', 'external_communication'],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
  {
    id: 'commerce',
    labelFr: 'Commerce & Retail',
    labelEn: 'Commerce & Retail',
    summaryFr:
      'Automatisation fluide du support et des communications avec plafond de paiement encadré et validation des remboursements élevés.',
    summaryEn:
      'Smooth support and messaging automation with capped payment execution and human approval above ceiling.',
    complianceFocus: 'E-commerce / KYC Marchand',
    recommendedVersionNameFr: 'Modèle Commerce & E-commerce',
    recommendedVersionNameEn: 'Commerce & Retail Blueprint',
    maxTransactionAmount: 150000,
    prohibitedCategories: ['data_deletion'],
    approvalRequiredCategories: ['financial_transaction', 'confidential_access'],
    allowedCategories: ['read_reporting', 'system_monitoring', 'external_communication'],
  },
  {
    id: 'technology',
    labelFr: 'Technologie & IA / SaaS',
    labelEn: 'Technology & AI / SaaS',
    summaryFr:
      'Gouvernance équilibrée pour pipelines CI/CD, API et webhooks : lecture/monitoring ouverts, transactions et données sensibles contrôlées.',
    summaryEn:
      'Balanced governance for CI/CD, APIs, and webhooks: open observability, gated financial and confidential ops.',
    complianceFocus: 'SOC 2 / ISO 27001',
    recommendedVersionNameFr: 'Modèle Technologie & SaaS',
    recommendedVersionNameEn: 'Technology & SaaS Blueprint',
    maxTransactionAmount: 250000,
    prohibitedCategories: ['data_deletion'],
    approvalRequiredCategories: [
      'financial_transaction',
      'confidential_access',
      'external_communication',
    ],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
  {
    id: 'industry',
    labelFr: 'Industrie & Énergie',
    labelEn: 'Industry & Energy',
    summaryFr:
      'Sécurité des systèmes industriels et achats matières : télémétrie autorisée, commandes fournisseurs validées humainement.',
    summaryEn:
      'Industrial telemetry open while supplier orders, external dispatches, and sensitive deletions remain protected.',
    complianceFocus: 'OT/ICS / ISO 27019',
    recommendedVersionNameFr: 'Modèle Industrie & Énergie',
    recommendedVersionNameEn: 'Industry & Energy Blueprint',
    maxTransactionAmount: 500000,
    prohibitedCategories: ['data_deletion', 'confidential_access'],
    approvalRequiredCategories: ['financial_transaction', 'external_communication'],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
  {
    id: 'education',
    labelFr: 'Éducation & Formation',
    labelEn: 'Education',
    summaryFr:
      'Protection des données étudiants et enseignants : accès aux rapports pédagogiques ouvert, paiements et données privées supervisés.',
    summaryEn:
      'Student and faculty data protection: academic reporting allowed, payments and private records supervised.',
    complianceFocus: 'FERPA / RGPD Éducation',
    recommendedVersionNameFr: 'Modèle Éducation & Campus',
    recommendedVersionNameEn: 'Education & Campus Blueprint',
    maxTransactionAmount: 75000,
    prohibitedCategories: ['data_deletion', 'confidential_access'],
    approvalRequiredCategories: ['financial_transaction', 'external_communication'],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
  {
    id: 'transport',
    labelFr: 'Transport & Logistique',
    labelEn: 'Transport & Logistics',
    summaryFr:
      'Suivi de flotte et notifications clients actifs ; règlements douaniers/transporteurs et suppressions protégés.',
    summaryEn:
      'Live fleet monitoring and customer updates enabled; carrier settlements and ledger deletions gated.',
    complianceFocus: 'Douanes / Chaîne logistique',
    recommendedVersionNameFr: 'Modèle Transport & Logistique',
    recommendedVersionNameEn: 'Transport & Logistics Blueprint',
    maxTransactionAmount: 300000,
    prohibitedCategories: ['data_deletion'],
    approvalRequiredCategories: ['financial_transaction', 'confidential_access'],
    allowedCategories: ['read_reporting', 'system_monitoring', 'external_communication'],
  },
  {
    id: 'services',
    labelFr: 'Services & Conseil',
    labelEn: 'Services & Consulting',
    summaryFr:
      'Workflows clients et facturation encadrés : accès rapports autorisé, engagements externes et paiements validés.',
    summaryEn:
      'Client delivery and billing guardrails: reporting open, external dispatches and payments reviewed.',
    complianceFocus: 'Secret professionnel / SLA',
    recommendedVersionNameFr: 'Modèle Services & Conseil',
    recommendedVersionNameEn: 'Services & Consulting Blueprint',
    maxTransactionAmount: 200000,
    prohibitedCategories: ['data_deletion'],
    approvalRequiredCategories: [
      'financial_transaction',
      'confidential_access',
      'external_communication',
    ],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
  {
    id: 'international_org',
    labelFr: 'Organisation internationale',
    labelEn: 'International Organization',
    summaryFr:
      'Gouvernance souveraine multi-pays : traçabilité maximale, aucune suppression automatisée et double contrôle budgétaire.',
    summaryEn:
      'Multi-country sovereign governance: zero automated deletions, strict confidential guardrails, budget review.',
    complianceFocus: 'Souveraineté / Audit multi-pays',
    recommendedVersionNameFr: 'Modèle Organisation Internationale',
    recommendedVersionNameEn: 'International Org Blueprint',
    maxTransactionAmount: 150000,
    prohibitedCategories: ['data_deletion', 'confidential_access'],
    approvalRequiredCategories: ['financial_transaction', 'external_communication'],
    allowedCategories: ['read_reporting', 'system_monitoring'],
  },
];

export function getSectorTemplate(sectorId: string | null | undefined): SectorGovernanceTemplate | undefined {
  if (!sectorId) return undefined;
  return SECTOR_GOVERNANCE_TEMPLATES.find((tpl) => tpl.id === sectorId);
}

export function applySectorTemplateToPolicy(
  currentPolicy: PolicyConfig,
  template: SectorGovernanceTemplate
): PolicyConfig {
  return {
    ...currentPolicy,
    maxTransactionAmount: template.maxTransactionAmount,
    prohibitedCategories: [...template.prohibitedCategories],
    approvalRequiredCategories: [...template.approvalRequiredCategories],
    allowedCategories: [...template.allowedCategories],
    agentPermissions: { ...currentPolicy.agentPermissions },
  };
}
