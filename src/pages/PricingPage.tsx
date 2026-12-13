import React from 'react';
import { Check, Info } from 'lucide-react';
import { useNexus } from '../state/NexusContext';
import { PublicFooter } from '../components/PublicFooter';

const COPY = {
  fr: {
    eyebrow: 'Tarifs',
    title: 'Des forfaits simples, en FCFA.',
    subtitle:
      'Payez chaque mois via Wave, Orange Money ou PayPal. Un abonnement n’est activé qu’après confirmation réelle du paiement par le prestataire.',
    perMonth: '/ mois',
    includedAgents: (n: number) => (n === 0 ? 'Aucun agent inclus' : `${n} agent IA inclus`),
    extraAgent: (p: string) => `Agent supplémentaire : ${p} FCFA / mois`,
    choose: 'Choisir ce forfait',
    manage: 'Gérer mon abonnement',
    popular: 'Recommandé',
    note: 'Les prix affichés proviennent directement du catalogue serveur.',
    compareTitle: 'Comparaison',
    rows: ['Prix mensuel', 'Agents IA inclus', 'Agent supplémentaire'],
  },
  en: {
    eyebrow: 'Pricing',
    title: 'Simple plans, in FCFA.',
    subtitle:
      'Pay monthly with Wave, Orange Money or PayPal. A subscription is only activated after the provider genuinely confirms the payment.',
    perMonth: '/ month',
    includedAgents: (n: number) => (n === 0 ? 'No agent included' : `${n} AI agent included`),
    extraAgent: (p: string) => `Extra agent: ${p} FCFA / month`,
    choose: 'Choose this plan',
    manage: 'Manage my subscription',
    popular: 'Recommended',
    note: 'Prices shown come directly from the server catalog.',
    compareTitle: 'Comparison',
    rows: ['Monthly price', 'Included AI agents', 'Extra agent'],
  },
};

export const PricingPage: React.FC = () => {
  const { navigate, settings, plansCatalog, user } = useNexus();
  const lang = settings.language === 'en' ? 'en' : 'fr';
  const c = COPY[lang];
  const fmt = (n: number) => n.toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR');
  const plans = plansCatalog.filter((p) => p.isActive);

  const handleChoose = () => navigate(user ? 'subscriptions' : 'account');

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-6xl flex-col items-start gap-5 px-4 pb-10 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <p className="font-mono text-xs uppercase tracking-widest text-blue-400">{c.eyebrow}</p>
        <h1 className="text-balance font-display text-3xl font-bold leading-tight text-slate-900 dark:text-white sm:text-5xl">
          {c.title}
        </h1>
        <p className="max-w-2xl text-pretty text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {c.subtitle}
        </p>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-5 px-4 pb-10 sm:px-6 md:grid-cols-2 lg:px-8">
        {plans.map((plan) => {
          const highlighted = plan.code === 'PRO';
          const features = lang === 'en' ? plan.featuresEn : plan.featuresFr;
          return (
            <article
              key={plan.code}
              className={`relative flex flex-col gap-5 rounded-3xl border p-6 sm:p-8 ${
                highlighted
                  ? 'border-blue-500/50 bg-gradient-to-b from-blue-600/10 to-violet-600/5 shadow-[0_0_60px_-20px_rgba(59,130,246,0.55)]'
                  : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold tracking-wide text-slate-900 dark:text-white">
                  {plan.name}
                </h2>
                {highlighted && (
                  <span className="rounded-full bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-300">
                    {c.popular}
                  </span>
                )}
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {lang === 'en' ? plan.descriptionEn : plan.descriptionFr}
              </p>
              <p className="flex items-baseline gap-2">
                <span className="font-display text-4xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {fmt(plan.monthlyPriceFcfa)}
                </span>
                <span className="text-sm text-slate-500 dark:text-slate-400">FCFA {c.perMonth}</span>
              </p>
              <ul className="flex flex-col gap-2.5">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={handleChoose}
                className={`mt-auto inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  highlighted
                    ? 'bg-blue-600 text-white hover:bg-blue-500'
                    : 'border border-slate-300 text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:text-slate-100 dark:hover:bg-white/5'
                }`}
              >
                {user ? c.manage : c.choose}
              </button>
            </article>
          );
        })}
      </section>

      {plans.length > 0 && (
        <section className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pb-8 sm:px-6 lg:px-8">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{c.compareTitle}</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="bg-slate-50 dark:bg-white/[0.04]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium text-slate-500 dark:text-slate-400">
                    <span className="sr-only">{c.compareTitle}</span>
                  </th>
                  {plans.map((p) => (
                    <th key={p.code} scope="col" className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                <tr>
                  <th scope="row" className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">{c.rows[0]}</th>
                  {plans.map((p) => (
                    <td key={p.code} className="px-4 py-3 tabular-nums text-slate-800 dark:text-slate-200">
                      {fmt(p.monthlyPriceFcfa)} FCFA
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">{c.rows[1]}</th>
                  {plans.map((p) => (
                    <td key={p.code} className="px-4 py-3 text-slate-800 dark:text-slate-200">
                      {c.includedAgents(p.includedAgents)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">{c.rows[2]}</th>
                  {plans.map((p) => (
                    <td key={p.code} className="px-4 py-3 tabular-nums text-slate-800 dark:text-slate-200">
                      {c.extraAgent(fmt(p.extraAgentPriceFcfa))}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 pb-16 text-xs text-slate-500 dark:text-slate-400 sm:px-6 lg:px-8">
        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {c.note}
      </p>

      <PublicFooter />
    </div>
  );
};
