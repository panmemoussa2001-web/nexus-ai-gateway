import React from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  FileText,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useNexus } from '../state/NexusContext';
import { PublicFooter } from '../components/PublicFooter';

const COPY = {
  fr: {
    eyebrow: 'Fonctionnalités',
    title: 'Tout ce qu’il faut pour gouverner vos agents IA.',
    subtitle:
      'NEXUS évalue chaque action demandée par un agent avant son exécution et rend une décision explicite, journalisée et vérifiable.',
    decisionsTitle: 'Trois décisions, aucune ambiguïté',
    decisions: [
      { tag: 'ALLOW', text: 'L’action respecte vos règles : elle est autorisée et journalisée.' },
      { tag: 'BLOCK', text: 'L’action viole une règle : elle est refusée avec la raison exacte.' },
      { tag: 'HUMAN APPROVAL REQUIRED', text: 'L’action est sensible : un humain doit la valider.' },
    ],
    features: [
      { title: 'Moteur de politiques', text: 'Seuils de montant, actions interdites, destinataires et règles par agent.' },
      { title: 'Centre d’approbation', text: 'File des demandes en attente, validation ou refus avec traçabilité.' },
      { title: 'Journaux d’audit', text: 'Chaque décision est enregistrée avec son contexte, sa date et son résultat.' },
      { title: 'Gestion des agents', text: 'Création, suspension, permissions et statistiques par agent.' },
      { title: 'Clés API v1', text: 'Clés hachées côté serveur, affichées une seule fois à la création.' },
      { title: 'Organisations & rôles', text: 'Équipes, invitations et permissions contrôlées côté serveur.' },
    ],
    cta: 'Voir les tarifs',
    secondary: 'Lire la documentation',
  },
  en: {
    eyebrow: 'Features',
    title: 'Everything you need to govern your AI agents.',
    subtitle:
      'NEXUS evaluates every action an agent requests before it runs and returns an explicit, logged and verifiable decision.',
    decisionsTitle: 'Three decisions, zero ambiguity',
    decisions: [
      { tag: 'ALLOW', text: 'The action respects your rules: it is allowed and logged.' },
      { tag: 'BLOCK', text: 'The action breaks a rule: it is refused with the exact reason.' },
      { tag: 'HUMAN APPROVAL REQUIRED', text: 'The action is sensitive: a human must approve it.' },
    ],
    features: [
      { title: 'Policy engine', text: 'Amount thresholds, forbidden actions, recipients and per-agent rules.' },
      { title: 'Approval center', text: 'Queue of pending requests, approve or reject with full traceability.' },
      { title: 'Audit logs', text: 'Every decision is stored with its context, timestamp and outcome.' },
      { title: 'Agent management', text: 'Create, suspend, scope permissions and review per-agent stats.' },
      { title: 'v1 API keys', text: 'Keys hashed server-side and shown only once at creation.' },
      { title: 'Organizations & roles', text: 'Teams, invitations and permissions enforced on the server.' },
    ],
    cta: 'See pricing',
    secondary: 'Read the docs',
  },
};

const FEATURE_ICONS = [ShieldCheck, UserCheck, FileText, Bot, KeyRound, Users];
const DECISION_STYLES = [
  'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
  'text-rose-400 border-rose-500/30 bg-rose-500/10',
  'text-amber-400 border-amber-500/30 bg-amber-500/10',
];
const DECISION_ICONS = [CheckCircle2, ShieldAlert, UserCheck];

export const FeaturesPage: React.FC = () => {
  const { navigate, settings } = useNexus();
  const c = settings.language === 'en' ? COPY.en : COPY.fr;

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-12 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <p className="font-mono text-xs uppercase tracking-widest text-blue-400">{c.eyebrow}</p>
        <h1 className="max-w-3xl text-balance font-display text-3xl font-bold leading-tight text-slate-900 dark:text-white sm:text-5xl">
          {c.title}
        </h1>
        <p className="max-w-2xl text-pretty text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {c.subtitle}
        </p>
      </section>

      <section className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pb-14 sm:px-6 lg:px-8">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{c.decisionsTitle}</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {c.decisions.map((d, i) => {
            const Icon = DECISION_ICONS[i];
            return (
              <div
                key={d.tag}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <span
                  className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${DECISION_STYLES[i]}`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {d.tag}
                </span>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{d.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-8">
        {c.features.map((f, i) => {
          const Icon = FEATURE_ICONS[i];
          return (
            <article
              key={f.title}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 transition-colors hover:border-blue-500/40 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500/20 to-violet-500/20 text-blue-400">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{f.title}</h3>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{f.text}</p>
            </article>
          );
        })}
      </section>

      <section className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pb-20 sm:flex-row sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => navigate('pricing')}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {c.cta}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => navigate('documentation')}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
        >
          {c.secondary}
        </button>
      </section>

      <PublicFooter />
    </div>
  );
};
