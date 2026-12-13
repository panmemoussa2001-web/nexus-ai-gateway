import React from 'react';
import { BookOpen, CreditCard, LifeBuoy, MessageSquare } from 'lucide-react';
import { useNexus } from '../state/NexusContext';
import { PageId } from '../types/nexus';
import { PublicFooter } from '../components/PublicFooter';

const COPY = {
  fr: {
    eyebrow: 'Assistance',
    title: 'Comment pouvons-nous vous aider ?',
    subtitle: 'Consultez la documentation ou écrivez directement à l’équipe NEXUS depuis votre espace.',
    cards: [
      { title: 'Documentation', text: 'Guides de démarrage, API v1 et intégration des agents.', cta: 'Ouvrir la documentation' },
      { title: 'Contacter l’équipe', text: 'Envoyez un message suivi depuis la messagerie NEXUS.', cta: 'Écrire un message' },
      { title: 'Facturation', text: 'Questions sur un paiement, un forfait ou une facture.', cta: 'Voir la facturation' },
    ],
    faqTitle: 'Questions fréquentes',
    faq: [
      {
        q: 'Quand mon abonnement est-il activé ?',
        a: 'Uniquement après la confirmation du paiement par le prestataire (Wave, Orange Money ou PayPal), vérifiée côté serveur.',
      },
      {
        q: 'Mes clés API sont-elles stockées en clair ?',
        a: 'Non. Elles sont hachées côté serveur et ne sont affichées intégralement qu’une seule fois, à la création.',
      },
      {
        q: 'Que se passe-t-il si une action est sensible ?',
        a: 'NEXUS renvoie HUMAN APPROVAL REQUIRED et place la demande dans le centre d’approbation jusqu’à validation.',
      },
    ],
  },
  en: {
    eyebrow: 'Support',
    title: 'How can we help?',
    subtitle: 'Browse the documentation or message the NEXUS team directly from your workspace.',
    cards: [
      { title: 'Documentation', text: 'Getting started guides, v1 API and agent integration.', cta: 'Open the docs' },
      { title: 'Contact the team', text: 'Send a tracked message through NEXUS messaging.', cta: 'Write a message' },
      { title: 'Billing', text: 'Questions about a payment, a plan or an invoice.', cta: 'View billing' },
    ],
    faqTitle: 'Frequently asked questions',
    faq: [
      {
        q: 'When is my subscription activated?',
        a: 'Only after the provider (Wave, Orange Money or PayPal) confirms the payment, verified server-side.',
      },
      {
        q: 'Are my API keys stored in plain text?',
        a: 'No. They are hashed server-side and shown in full only once, at creation.',
      },
      {
        q: 'What happens when an action is sensitive?',
        a: 'NEXUS returns HUMAN APPROVAL REQUIRED and queues the request in the approval center until reviewed.',
      },
    ],
  },
};

const CARD_ICONS = [BookOpen, MessageSquare, CreditCard];

export const SupportPage: React.FC = () => {
  const { navigate, settings, user } = useNexus();
  const c = settings.language === 'en' ? COPY.en : COPY.fr;
  const targets: PageId[] = ['documentation', user ? 'messaging' : 'account', user ? 'billing' : 'pricing'];

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-10 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <p className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-blue-400">
          <LifeBuoy className="h-4 w-4" aria-hidden="true" />
          {c.eyebrow}
        </p>
        <h1 className="text-balance font-display text-3xl font-bold leading-tight text-slate-900 dark:text-white sm:text-5xl">
          {c.title}
        </h1>
        <p className="max-w-2xl text-pretty text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {c.subtitle}
        </p>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-14 sm:px-6 md:grid-cols-3 lg:px-8">
        {c.cards.map((card, i) => {
          const Icon = CARD_ICONS[i];
          return (
            <article
              key={card.title}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <Icon className="h-5 w-5 text-violet-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">{card.title}</h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{card.text}</p>
              <button
                type="button"
                onClick={() => navigate(targets[i])}
                className="mt-auto inline-flex min-h-11 w-fit items-center text-sm font-semibold text-blue-500 hover:text-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-md"
              >
                {card.cta}
              </button>
            </article>
          );
        })}
      </section>

      <section className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pb-20 sm:px-6 lg:px-8">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{c.faqTitle}</h2>
        {c.faq.map((item) => (
          <details
            key={item.q}
            className="group rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <summary className="cursor-pointer list-none text-sm font-semibold text-slate-900 dark:text-white">
              {item.q}
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{item.a}</p>
          </details>
        ))}
      </section>

      <PublicFooter />
    </div>
  );
};
