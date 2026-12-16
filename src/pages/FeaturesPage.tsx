import React from 'react';
import {
  ArrowRight,
  Bot,
  CheckSquare,
  CreditCard,
  FileText,
  KeyRound,
  Lock,
  Plug,
  Shield,
  Smartphone,
  Users,
} from 'lucide-react';
import { useNexus } from '../state/NexusContext';
import type { PageId } from '../types/nexus';

interface FeatureBlock {
  icon: React.ComponentType<{ className?: string }>;
  titleFr: string;
  titleEn: string;
  descFr: string;
  descEn: string;
  target: PageId;
  actionFr: string;
  actionEn: string;
}

const FEATURES: FeatureBlock[] = [
  {
    icon: Shield,
    titleFr: 'Moteur de politiques déterministes (5 règles)',
    titleEn: 'Deterministic Policy Engine (5 Rules)',
    descFr: 'Évaluation stricte des interdictions explicites, plafonds financiers, catégories sensibles et complétude des requêtes avant toute action.',
    descEn: 'Strict ordered evaluation of explicit prohibitions, monetary ceilings, sensitive categories, and payload completeness.',
    target: 'policies',
    actionFr: 'Configurer les règles',
    actionEn: 'Configure Policies',
  },
  {
    icon: Bot,
    titleFr: 'Gestion des agents IA & Clés dédiées',
    titleEn: 'AI Agent Registry & Per-Agent Keys',
    descFr: 'Enregistrez vos agents, activez ou suspendez leur exécution et générez des clés API liées directement à chaque agent.',
    descEn: 'Register agents, toggle operational status, and issue scoped SDK API keys bound directly to each agent.',
    target: 'agents',
    actionFr: 'Gérer mes agents',
    actionEn: 'Manage Agents',
  },
  {
    icon: CheckSquare,
    titleFr: 'Centre de validation humaine (Human-in-the-Loop)',
    titleEn: 'Human Approval Queue',
    descFr: 'Bloquez automatiquement les virements sensibles ou communications externes jusqu’à approbation explicite d’un opérateur.',
    descEn: 'Pause high-impact disbursements or external communications until explicitly approved or rejected by an operator.',
    target: 'approvals',
    actionFr: 'Voir les approbations',
    actionEn: 'Open Approvals',
  },
  {
    icon: KeyRound,
    titleFr: 'API Publique v1 & SDK Multi-langages',
    titleEn: 'Public API v1 & Multi-Agent SDK',
    descFr: 'Intégrez la passerelle via /api/v1/authorize, /api/v1/actions et /api/v1/agents avec clés SHA-256 et révocation instantanée.',
    descEn: 'Connect external runtimes via /api/v1/authorize, /api/v1/actions, and /api/v1/agents with SHA-256 keys.',
    target: 'api',
    actionFr: 'Gérer les clés API',
    actionEn: 'Open API Platform',
  },
  {
    icon: Smartphone,
    titleFr: 'Vérification E-mail OTP & Multi-appareils',
    titleEn: 'Email OTP Verification & Multi-Device Sessions',
    descFr: 'Inscription avec code de vérification par e-mail à 6 chiffres (Resend / Brevo), minuterie de validité et révocation par appareil.',
    descEn: 'Registration with 6-digit email OTP verification (Resend / Brevo), live expiry timer, and per-device session revocation.',
    target: 'register',
    actionFr: 'Créer un compte',
    actionEn: 'Register Account',
  },
  {
    icon: CreditCard,
    titleFr: 'Abonnements FCFA & Facturation transparente',
    titleEn: 'FCFA Subscriptions & Automated Invoicing',
    descFr: 'Plans STARTER (5 000 FCFA) et PRO (10 000 FCFA, 1 agent inclus) avec prestataires configurés Wave, Orange Money et PayPal.',
    descEn: 'STARTER (5,000 FCFA) and PRO (10,000 FCFA, 1 free agent) plans with Wave, Orange Money, and PayPal connectors.',
    target: 'subscriptions',
    actionFr: 'Voir les tarifs',
    actionEn: 'View Pricing',
  },
  {
    icon: Users,
    titleFr: 'Organisations, Équipes & Isolation',
    titleEn: 'Organizations, Teams & Tenant Isolation',
    descFr: 'Compartimentez les agents, connecteurs, politiques et journaux entre vos différentes entités ou clients.',
    descEn: 'Isolate agents, connectors, policies, and audit trails across business units or client workspaces.',
    target: 'organizations',
    actionFr: 'Gérer les organisations',
    actionEn: 'Open Organizations',
  },
  {
    icon: Plug,
    titleFr: 'Connecteurs métiers & Webhooks',
    titleEn: 'Enterprise Connectors & Webhooks',
    descFr: 'Centralisez les passerelles comptables, CRM, messagerie et systèmes bancaires avec contrôle d’accès centralisé.',
    descEn: 'Connect ERP, CRM, messaging, and financial gateways behind unified access policies.',
    target: 'integrations',
    actionFr: 'Voir les connecteurs',
    actionEn: 'Open Connectors',
  },
  {
    icon: FileText,
    titleFr: 'Journaux d’audit & Analytique temps réel',
    titleEn: 'Security Audit Logs & Live Analytics',
    descFr: 'Explorez l’historique filtrable des décisions, les règles les plus déclenchées et les métriques temps réel de la passerelle.',
    descEn: 'Inspect searchable decision logs, top triggered rules, and live gateway throughput metrics.',
    target: 'audit',
    actionFr: 'Consulter les journaux',
    actionEn: 'Inspect Logs',
  },
];

export const FeaturesPage: React.FC = () => {
  const { settings, navigate, t } = useNexus();
  const isFr = settings.language === 'fr';

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-3xl space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Fonctionnalités de gouvernance et sécurité IA' : 'Enterprise AI Governance & Security Capabilities'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Tous les modules opérationnels de NEXUS AI GATEWAY pour superviser, autoriser et facturer vos agents IA.'
              : 'Every operational NEXUS AI GATEWAY module for supervising, authorizing, and billing enterprise AI agents.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('subscriptions')}
          className="inline-flex items-center gap-2 rounded-md bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap self-start sm:self-auto"
        >
          <CreditCard className="h-4 w-4" aria-hidden="true" />
          <span>{isFr ? 'Voir les tarifs' : 'View Pricing'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feat) => {
          const Icon = feat.icon;
          return (
            <section
              key={feat.titleEn}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-blue-500/40 transition-colors"
            >
              <div className="space-y-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-blue-600/10 text-blue-600 dark:text-blue-400">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {isFr ? feat.titleFr : feat.titleEn}
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {isFr ? feat.descFr : feat.descEn}
                </p>
              </div>

              <button
                type="button"
                onClick={() => navigate(feat.target)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start"
              >
                <span>{isFr ? feat.actionFr : feat.actionEn}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </section>
          );
        })}
      </div>

      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-violet-500" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Prêt pour le déploiement cloud' : 'Cloud Deployment Ready'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isFr
                ? 'Frontend React déployé sur Vercel et API Edge sur Cloudflare Workers + D1 (nexus-auth-db).'
                : 'React frontend deployed on Vercel with Cloudflare Workers + D1 (nexus-auth-db) edge API.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('documentation')}
          className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070D1A] px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          {t.nav.documentation}
        </button>
      </section>
    </div>
  );
};
