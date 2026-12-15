# NEXUS AI GATEWAY

**Trust. Control. Intelligence.** — Plateforme SaaS internationale de sécurité, de gouvernance et de contrôle des agents IA pour les entreprises.

Fondé par **Adama Watt** (Fondateur & PDG).

---

## 1. Architecture Technique

NEXUS AI GATEWAY repose sur une architecture modulaire multi-tenant :

- **Frontend (Vercel / Vite + React 19 + TypeScript + Tailwind CSS v4)** : Interface multilingue **11 langues** (`fr`, `en`, `es`, `pt`, `de`, `it`, `ar` RTL, `zh`, `ja`, `tr`, `ru`), devise multi-monnaie (`XOF` / `EUR` / `USD` avec tarification canonique FCFA), modèles de gouvernance multi-secteurs et 18+ modules dédiés (Accueil, Présentation, Fonctionnalités, Tarifs, Inscription, Connexion, Vérification OTP, Mot de passe oublié, Tableau de bord live, Organisations, Mes agents, Politiques, Simulateur, Centre d’approbation, Connecteurs, Journaux de sécurité, Analytique, Clés API, Abonnement & Facturation FCFA, Messagerie, Paramètres, Documentation, Owner Control Center).
- **Backend Edge (Cloudflare Workers + D1)** (`worker.ts`, `shared/edgeHandler.ts`, `wrangler.toml`) : Base SQL relationnelle Cloudflare D1 `nexus-auth-db` (`binding = "DB"`), isolation stricte par utilisateur et organisation, authentification PBKDF2-SHA256 (100 000 itérations), sessions HMAC-SHA256 + cookies `HttpOnly`, limitation anti-force brute (`rate_limits`).
- **Backend Local / Node.js** (`server.ts`, `server/sqliteStore.ts`) : Serveur Express + SQLite partageant exactement le même routeur métier que le Worker Cloudflare.

---

## 2. Démarrage Rapide (Local)

```bash
npm install
cp .env.example .env
npm run dev
```

L'application démarre sur `http://localhost:3000`.

### Scripts principaux

- `npm run build` : Compile le frontend Vite dans `dist/`.
- `npm run lint` : Vérifie le typage TypeScript (`tsc --noEmit`).
- `npx tsx --test src/engine/policyEngine.test.ts server/authStore.test.ts server/saasBilling.test.ts shared/billing.test.ts shared/edgeHandler.test.ts shared/paymentProviders.test.ts shared/platformServices.test.ts shared/i18n.test.ts shared/sectorTemplates.test.ts` : Exécute la suite complète de tests unitaires et d'intégration.

---

## 3. API Publique v1 & Clés par Agent

Créez des clés API dans **Clés API** ou directement sur chaque fiche dans **Mes agents**. Lorsqu'une clé est liée à un `agentId`, l'appel à `/api/v1/authorize` associe automatiquement la requête à cet agent sans avoir à dupliquer `agentId` dans le corps JSON.

```bash
curl -X POST https://votre-worker.workers.dev/api/v1/authorize \
  -H "Authorization: Bearer nxs_live_VOTRE_CLE_API" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "Virement fournisseur",
    "category": "financial_transaction",
    "amount": 45000,
    "description": "Règlement facture #INV-2026"
  }'
```

Endpoints disponibles :
- `GET /api/health` : État du Worker, du schéma Cloudflare D1 et disponibilité E-mail / SMS.
- `GET /api/dashboard/summary` : Métriques agrégées temps réel du compte connecté.
- `POST /api/v1/authorize` : Évaluation déterministe d'une action d'agent via clé API.
- `GET /api/v1/actions` : Historique des actions de l'organisation.
- `GET /api/v1/agents` : Agents enregistrés dans l'organisation.
- `POST /api/v1/approvals/:id/decision` : Décision d'approbation / rejet.

---

## 4. Variables d'Environnement

Voir `.env.example` pour le détail complet :

| Variable | Rôle |
| --- | --- |
| `VITE_API_BASE_URL` | URL publique du Worker Cloudflare lorsque le frontend Vercel appelle un domaine backend distinct |
| `APP_URL` / `ALLOWED_ORIGINS` | Origine HTTPS du frontend (ex. URL Vercel) pour CORS et redirections paiement |
| `SESSION_SECRET` | Secret HMAC (>= 32 caractères) requis en production pour signer les jetons de session |
| `ADMIN_BOOTSTRAP_SECRET` | Clé optionnelle sécurisant l'activation du premier rôle Administrateur |
| `RESEND_API_KEY` ou `BREVO_API_KEY` + `MAIL_FROM` | Envoi transactionnel d'e-mails OTP et alertes de sécurité |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` ou `SMS_WEBHOOK_URL` | Envoi transactionnel de codes OTP et alertes par SMS (retourne HTTP 503 si non configuré) |
| `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` | Paiements Wave Business (FCFA) |
| `ORANGE_MONEY_CLIENT_ID`, `ORANGE_MONEY_CLIENT_SECRET`, `ORANGE_MONEY_MERCHANT_KEY` | Paiements Orange Money Sénégal API v1 |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | Paiements PayPal Business |

---

## 5. Déploiement Cloudflare Workers + D1 & Vercel

### Étape 1 — Appliquer les migrations Cloudflare D1 (`nexus-auth-db`)

```bash
npx wrangler d1 migrations apply nexus-auth-db --remote
```

*(Les migrations `0001` à `0014` sont additives et préservent toutes les données existantes.)*

### Étape 2 — Configurer les secrets & déployer le Worker

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put APP_URL
npx wrangler secret put ALLOWED_ORIGINS
# Optionnel selon vos prestataires actifs :
npx wrangler secret put BREVO_API_KEY
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put TWILIO_ACCOUNT_SID
npx wrangler secret put TWILIO_AUTH_TOKEN
npx wrangler secret put TWILIO_FROM_NUMBER

npm run build
npx wrangler deploy
```

### Étape 3 — Déployer le Frontend sur Vercel

1. Connectez le dépôt GitHub `nexus-ai-gateway` sur Vercel (`vercel.json` gère la réécriture SPA hors `/api/*`).
2. Ajoutez la variable d'environnement `VITE_API_BASE_URL` pointant vers l'URL de votre Worker Cloudflare (`https://<worker>.workers.dev`).
3. Ajoutez l'URL Vercel finale dans `ALLOWED_ORIGINS` / `APP_URL` côté Cloudflare Worker afin d'autoriser les cookies de session et requêtes CORS.
