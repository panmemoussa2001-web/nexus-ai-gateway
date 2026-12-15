import React from 'react';
import { BookOpen, Code2, KeyRound, Rocket, Server, ShieldCheck } from 'lucide-react';
import { useNexus } from '../state/NexusContext';

const API_CURL_EXAMPLE = `curl -X POST https://votre-worker.workers.dev/api/v1/authorize \\
  -H "Authorization: Bearer nxs_live_VOTRE_CLE_AGENT" \\
  -H "Content-Type: application/json" \\
  -d '{
    "action": "Virement fournisseur",
    "category": "financial_transaction",
    "amount": 45000,
    "description": "Paiement facture fournisseur #INV-2026"
  }'`;

const ENV_VARS_LIST = [
  { key: 'VITE_API_BASE_URL', descFr: 'URL publique du Worker Cloudflare lorsque le frontend Vercel et le backend sont hébergés séparément.', descEn: 'Public Cloudflare Worker URL when Vercel frontend and Worker backend are hosted on separate origins.' },
  { key: 'APP_URL / ALLOWED_ORIGINS', descFr: 'Origine HTTPS publique du frontend (ex. URL Vercel) pour CORS et liens de retour paiement.', descEn: 'Public HTTPS frontend origin (e.g., Vercel URL) for CORS and payment return URLs.' },
  { key: 'SESSION_SECRET', descFr: 'Secret serveur HMAC (>= 32 caractères) requis en production pour signer les sessions et jetons.', descEn: 'Server HMAC secret (>= 32 chars) required in production for session and token signing.' },
  { key: 'RESEND_API_KEY / BREVO_API_KEY / MAIL_FROM', descFr: 'Envoi réel des codes OTP et alertes de sécurité par e-mail (Resend ou Brevo).', descEn: 'Real transactional email delivery for OTP codes and security alerts (Resend or Brevo).' },
  { key: 'TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER / SMS_WEBHOOK_URL / SMS_WEBHOOK_AUTH_TOKEN', descFr: 'Envoi réel des codes OTP et alertes critiques par SMS (renvoie HTTP 503 si non configuré).', descEn: 'Real SMS OTP and critical alert delivery (returns HTTP 503 if unconfigured).' },
  { key: 'WAVE_API_KEY / ORANGE_MONEY_* / PAYPAL_*', descFr: 'Connecteurs de paiement FCFA et international avec vérification par webhook signé.', descEn: 'FCFA and international payment connectors with signed webhook verification.' },
];

export const DocumentationPage: React.FC = () => {
  const { settings, t } = useNexus();
  const isFr = settings.language === 'fr';

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t.docs.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.docs.subtitle}
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <span>{t.platformBanner}</span>
      </div>

      {/* Core Sections */}
      <div className="space-y-5">
        {t.docs.sections.map((section) => (
          <section
            key={section.title}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {section.title}
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {section.body}
            </p>
            {section.items && (
              <ul className="space-y-2 pt-1 text-sm text-slate-700 dark:text-slate-300 list-disc ps-5">
                {section.items.map((item) => (
                  <li key={item} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {/* Public API v1 & Per-Agent Keys */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 shrink-0 text-violet-500" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr
                ? '5. API Publique v1 & Clés dédiées par agent IA'
                : '5. Public API v1 & Per-Agent SDK Keys'}
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {isFr
              ? 'Chaque clé créée depuis Clés API ou directement sur une fiche Mes agents peut être liée à un agent précis (agentId). Lorsque l’agent appelle /api/v1/authorize sans préciser agentId dans le JSON, NEXUS résout automatiquement l’agent rattaché à la clé.'
              : 'Every key created from API Keys or directly on a My Agents card can be bound to a specific agent (agentId). When your runtime calls /api/v1/authorize without passing agentId in the JSON payload, NEXUS automatically resolves the bound agent.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="font-semibold text-blue-600 dark:text-blue-400">POST /api/v1/authorize</div>
              <div className="mt-1 font-sans text-slate-600 dark:text-slate-400">
                {isFr ? 'Évalue une intention d’agent et journalise la décision.' : 'Evaluates an agent intent and logs the outcome.'}
              </div>
            </div>
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="font-semibold text-violet-600 dark:text-violet-400">GET /api/v1/actions · /api/v1/agents</div>
              <div className="mt-1 font-sans text-slate-600 dark:text-slate-400">
                {isFr ? 'Consulte l’historique d’actions et les agents de l’organisation.' : 'Lists organization action history and registered agents.'}
              </div>
            </div>
          </div>
          <pre className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-100 leading-relaxed">
            <code>{API_CURL_EXAMPLE}</code>
          </pre>
        </section>

        {/* Environment Variables Reference */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? '6. Variables d’environnement & Secrets serveur' : '6. Environment Variables & Server Secrets'}
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {ENV_VARS_LIST.map((item) => (
              <div key={item.key} className="py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                <code className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0 sm:w-72">
                  {item.key}
                </code>
                <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  {isFr ? item.descFr : item.descEn}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Deployment Guide */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Rocket className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? '7. Déploiement Vercel + Cloudflare Workers & D1' : '7. Vercel + Cloudflare Workers & D1 Deployment'}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Server className="h-4 w-4 text-blue-500" aria-hidden="true" />
                <span>Cloudflare Workers & D1 (nexus-auth-db)</span>
              </div>
              <pre className="overflow-x-auto font-mono text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
{`npx wrangler d1 migrations apply nexus-auth-db --remote
npx wrangler secret put SESSION_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put MAIL_FROM
npx wrangler secret put TWILIO_ACCOUNT_SID
npx wrangler secret put TWILIO_AUTH_TOKEN
npx wrangler secret put TWILIO_FROM_NUMBER
npx wrangler deploy`}
              </pre>
            </div>
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Rocket className="h-4 w-4 text-violet-500" aria-hidden="true" />
                <span>Vercel Frontend (SPA Vite)</span>
              </div>
              <pre className="overflow-x-auto font-mono text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
{`VITE_API_BASE_URL=https://<votre-worker>.workers.dev
npm run build
# vercel.json redirige toutes les routes hors /api/* vers /index.html`}
              </pre>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
