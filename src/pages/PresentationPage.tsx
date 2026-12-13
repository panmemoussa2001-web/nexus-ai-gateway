import React from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Globe2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { NexusLogo } from '../components/NexusLogo';
import { useNexus } from '../state/NexusContext';

const SECTORS = [
  {
    nameFr: 'Banques, Assurances & Fintech',
    nameEn: 'Banking, Insurance & Fintech',
    descFr: 'Plafonds monétaires stricts, double validation humaine et traçabilité complète des transferts initiés par vos agents IA.',
    descEn: 'Strict monetary thresholds, dual human sign-off, and full traceability for AI-initiated financial workflows.',
  },
  {
    nameFr: 'PME & Grandes Entreprises',
    nameEn: 'SMBs & Global Enterprises',
    descFr: 'Isolation multi-organisations, rôles granulaires et clés SDK dédiées par service ou par agent déployé.',
    descEn: 'Multi-organization isolation, granular roles, and dedicated per-agent SDK keys across business units.',
  },
  {
    nameFr: 'Industries, Transport & Logistique',
    nameEn: 'Manufacturing, Transport & Logistics',
    descFr: 'Contrôle déterministe des ordres d’expédition, API ERP et automatisations sensibles sur le terrain.',
    descEn: 'Deterministic guardrails on dispatch orders, ERP webhooks, and operational automations.',
  },
  {
    nameFr: 'Santé, Éducation & Services',
    nameEn: 'Healthcare, Education & Services',
    descFr: 'Protection des données confidentielles, blocage automatique des suppressions non autorisées et journalisation conforme.',
    descEn: 'Confidential data access rules, automatic blocking of unauthorized deletions, and audit logging.',
  },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    titleFr: 'Authentification clé API & Agent lié',
    titleEn: 'API Key & Scoped Agent Identity',
    bodyFr: 'Vérification SHA-256 du jeton Bearer et résolution stricte de l’organisation et de l’agent IA rattaché.',
    bodyEn: 'SHA-256 Bearer key verification bound directly to the organization and assigned AI agent.',
  },
  {
    step: '02',
    titleFr: 'Quota SaaS, Abonnement & Statut',
    titleEn: 'SaaS Quota, Plan & Agent Status',
    bodyFr: 'Contrôle en temps réel de l’abonnement FCFA actif, des places incluses ou supplémentaires et de l’état de l’agent.',
    bodyEn: 'Real-time check of active FCFA subscription, included or extra slots, and agent operational status.',
  },
  {
    step: '03',
    titleFr: 'Moteur déterministe & Rétention d’approbation',
    titleEn: 'Deterministic Policy & Human Approval Queue',
    bodyFr: 'Application des 5 règles ordonnées (ALLOW, BLOCK, HUMAN APPROVAL REQUIRED) et écriture dans les journaux d’audit.',
    bodyEn: 'Ordered 5-rule evaluation issuing ALLOW, BLOCK, or HUMAN APPROVAL REQUIRED with isolated audit logs.',
  },
];

export const PresentationPage: React.FC = () => {
  const { settings, navigate, user, t } = useNexus();
  const isFr = settings.language === 'fr';

  return (
    <div className="space-y-8 max-w-6xl">
      {/* Page Header */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex items-center gap-2.5 text-xs font-mono text-blue-600 dark:text-blue-400">
              <NexusLogo size={22} />
              <span>{t.company.product}</span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <span className="font-sans font-medium text-slate-600 dark:text-slate-300">
                {t.company.foundedBy}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              {isFr
                ? 'Passerelle SaaS internationale de sécurité et de gouvernance pour agents IA'
                : 'International SaaS Security & Governance Gateway for Enterprise AI Agents'}
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {isFr
                ? 'NEXUS AI GATEWAY permet aux organisations de contrôler chaque action critique demandée par leurs agents autonomes avant exécution : politiques déterministes, validation humaine, clés SDK dédiées par agent et isolation multi-tenant sur infrastructure edge.'
                : 'NEXUS AI GATEWAY enables enterprises to authorize every critical request from autonomous AI agents before execution through deterministic policies, human review queues, per-agent SDK keys, and edge multi-tenant isolation.'}
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-col gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate(user ? 'dashboard' : 'register')}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap"
            >
              <span>
                {user
                  ? t.common.openDashboard
                  : isFr
                    ? 'Créer un compte entreprise'
                    : 'Create Enterprise Account'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => navigate('features')}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070D1A] px-5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <span>{t.nav.features}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Architecture Pipeline */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {isFr ? 'Architecture de contrôle en temps réel' : 'Real-Time Control Plane Architecture'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Chaque appel API v1 ou évaluation d’agent suit un cycle strict de vérification.'
              : 'Every API v1 invocation and agent evaluation traverses a strict verification lifecycle.'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {PIPELINE_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-2.5"
            >
              <div className="font-mono text-sm font-semibold text-violet-600 dark:text-violet-400">
                {item.step}
              </div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isFr ? item.titleFr : item.titleEn}
              </h3>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {isFr ? item.bodyFr : item.bodyEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Multi-Sector Coverage */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {isFr ? 'Conçu pour tous les secteurs critiques' : 'Built for Regulated & High-Trust Industries'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {isFr
                ? 'Une gouvernance uniforme adaptable aux réglementations locales et internationales.'
                : 'Uniform governance adaptable to regional and international enterprise compliance.'}
            </p>
          </div>
          <Globe2 className="hidden sm:block h-6 w-6 text-blue-500 shrink-0" aria-hidden="true" />
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {SECTORS.map((sector) => (
            <div
              key={sector.nameEn}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-2"
            >
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {isFr ? sector.nameFr : sector.nameEn}
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {isFr ? sector.descFr : sector.descEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Security & Commercial Readiness */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isFr ? 'Sécurité native Cloudflare Workers & D1' : 'Cloudflare Workers & D1 Native Security'}</span>
          </div>
          <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
              <span>
                {isFr
                  ? 'Hachage PBKDF2-SHA256 (100 000 itérations), sessions signées HMAC et révocation multi-appareils.'
                  : 'PBKDF2-SHA256 password hashing (100k iterations), HMAC-signed sessions, and per-device revocation.'}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" aria-hidden="true" />
              <span>
                {isFr
                  ? 'Tarification claire en FCFA : STARTER (5 000 FCFA/mois) et PRO (10 000 FCFA/mois avec 1 agent inclus).'
                  : 'Transparent FCFA billing: STARTER (5,000 FCFA/mo) and PRO (10,000 FCFA/mo with 1 included agent).'}
              </span>
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigate('subscriptions')}
            className="rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            {t.nav.subscriptions}
          </button>
          <button
            type="button"
            onClick={() => navigate('documentation')}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070D1A] px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {t.nav.documentation}
          </button>
        </div>
      </section>
    </div>
  );
};
