# Project memory

## Product intent & audience

- **NEXUS AI GATEWAY** : plateforme SaaS (frontend React + backend Express + worker Cloudflare) incluant authentification, facturation, paiements, gouvernance, organisations, simulateur, espace propriétaire, dashboard.
- Audiences visées : utilisateurs finaux (dashboard, simulateur, traductions FR) et propriétaires/admin (OwnerSpace, gouvernance).
- Projet importé depuis GitHub (`panmemoussa2001-web/nexus-ai-gateway`), stack Vite + React, démarrage full-stack via `npm run dev` (Express + `tsx server.ts`).

## Brand personality & voice

- Ton produit orienté professionnel/SaaS ; interface multilingue (système de traductions présent, français actif).
- Utilisateur communique en français ; répondre en français.

## Visual design & UX direction

- Styling via Tailwind (intégré à la config Vite React).
- Architecture frontend riche : 21 pages, composants réutilisables, contexte d'état global, moteur de règles métier, types partagés, données de démarrage.
- Client API robuste : gestion des erreurs réseau et des réponses non-JSON (pattern à préserver).
- Aucune direction visuelle précise inférée pour l'instant (pas d'analyse UI effectuée — diagnostic backend/build uniquement).

## Decisions, constraints & rationale

- **Diagnostic only** : l'utilisateur a explicitement interdit toute modification de fichiers, suppression de données, migration DB ou déploiement tant que le rapport n'est pas validé. Attendre son feu vert (« corrige-le ») avant tout changement.
- **Cause racine du build failure** : conflit ERESOLVE dans `package.json` — esbuild `^0.25.0` incompatible avec Vite `^8.3.0` (exige esbuild 0.27/0.28). L'installation échoue, donc `node_modules` absent et `vite build` ne peut pas s'exécuter. Ce n'est pas un problème de code applicatif.
- **Correctif minimal convenu** : passer esbuild à `^0.28.0` (outil interne, sans effet de bord). Alternative rejetée : downgrade Vite à 7 (changements plus nombreux).
- État du code vérifié et sain : frontend complet (pages, composants, contexte, moteur de règles, i18n, types), backend complet (~20 modules, serveur Express ~1 239 lignes, worker Cloudflare, adaptateur API), 12 migrations SQL intactes.
- Point de veille secondaire : `typescript ^7.0.2` très récent — envisager la série stable si problèmes futurs (non bloquant).
- Configuration valide : `index.html` → `src/main.tsx`, alias de chemins, config Vite React + Tailwind corrects.
- Authentification gérée côté backend (module dédié) ; secrets éventuels ne doivent jamais être stockés en mémoire.

## Open questions & assumptions

- Hypothèse : corriger esbuild suffira à rétablir install + build ; à valider en relançant la construction après correctif.
- Inconnu : comportement au runtime (backend, migrations, worker Cloudflare) — non testé car diagnostic sans exécution.
- Vérifier plus tard si TypeScript 7 pose des erreurs de typage au build.
- L'utilisateur n'a pas encore confirmé l'application du correctif.