# Project memory

## Product intent & audience

- **NEXUS AI GATEWAY** : plateforme SaaS (React/Vite + Express + worker Cloudflare) — passerelle de sécurité pour agents IA : authentification, organisations, espace client, centre de contrôle propriétaire, abonnements/paiements, notifications, gouvernance.
- Deux espaces : client (dashboard, agents IA, approbations, journal de sécurité, abonnement, factures, clés API, intégrations, assistance, paramètres) et propriétaire (utilisateurs, organisations, tarifs, approbations, incidents, paramètres plateforme).
- Cible : marché francophone (FCFA) ; vrai produit commercialisable, pas une maquette.
- Isolation stricte des données par client.

## Brand personality & voice

- Inspiration Apple : design épuré, animations discrètes, typographie élégante, excellente expérience mobile.
- Communication en français ; ton professionnel SaaS.

## Visual design & UX direction

- Tailwind via config Vite React ; 21 pages, composants réutilisables, contexte global, i18n (FR actif).
- Mobile-first obligatoire (Android) : navigation simple, menus adaptés, tableaux lisibles, boutons/formulaires adaptés, chargement rapide, messages d'erreur compréhensibles.
- Client API : gestion erreurs réseau et réponses non-JSON (pattern à préserver).

## Decisions, constraints & rationale

- **Méthode par phases imposée** (1 stabilité → 8 production) ; rapport attendu et accord explicite avant toute opération sensible (migration distante, déploiement, secrets, comptes clients).
- **PHASE 1 validée** : correctif esbuild `^0.28.0` (Vite 8) ; build OK (~1 698 modules), 45/45 tests, `/api/health` OK (SQLite, 44 tables). Bundle principal volumineux (747 Ko) — non bloquant.
- **PHASE 2 validée** (audit auth/sécurité/DB, aucun défaut trouvé, aucun fichier modifié) :
  - Mots de passe PBKDF2-SHA256 (100 000 itérations, sel, comparaison à temps constant) ; jamais en clair.
  - Sessions : jetons signés HMAC stockés en empreinte, expiration 12 h/30 j, révocation vérifiée à chaque requête ; révocation totale à la réinitialisation du mot de passe et à la suspension.
  - Anti-force brute par e-mail ET IP avec blocage temporaire ; anti-énumération (message uniforme, fausse vérification).
  - Rôle forcé à « client » à l'inscription ; permissions client contrôlées côté serveur ; routes admin doublement protégées (route + couche métier) ; auto-suspension/auto-rétrogradation admin interdites.
  - Isolation clients : requêtes tenant-scopées par identifiant utilisateur (35 requêtes facturation/agents vérifiées).
  - Schéma SQLite avec index adaptés ; 12 migrations intactes.
  - Webhooks : signature Wave vérifiée (rejet/log des signatures invalides), jeton Orange Money à temps constant, PayPal exige capture vérifiée serveur. Aucune confirmation de paiement sans validation serveur.
- **Prochaine étape : PHASE 3** (espace client et gestion des organisations) — accord utilisateur en attente.
- **Passerelle de sécurité** : chaque requête d'agent authentifiée, rattachée à une org, vérifiée par permissions, évaluée par règles configurables (limites financières, catégories, restrictions par agent), puis autorisée/bloquée/suspendue pour approbation humaine, et journalisée. Aucune exécution avant approbation.
- **Tarifs de départ** : STARTER 5 000 FCFA/mois ; PRO 10 000 FCFA/mois (1 agent inclus) ; agent supplémentaire 2 000 FCFA/mois. Prévoir offres annuelles/Entreprise. Tarifs modifiables par le propriétaire.
- **Intégrations non simulées** : paiements (Wave, Orange Money, PayPal), e-mails, SMS — rien d'actif tant que fournisseurs/clés non configurés et testés ; ne jamais considérer une capture d'écran comme preuve de paiement ; indiquer précisément ce qui manque.
- **Données** : pas de faux clients/revenus/paiements/témoignages affichés comme réels ; données de démo isolées si nécessaires ; dashboards sur données réelles uniquement.
- **Base/Cloudflare** : migrations non destructives, versionnées, documentées, testées ; pas de migration distante sans autorisation explicite ; ne pas toucher aux secrets ni à la production.
- Configs externes à prévoir (rien à faire maintenant) : clés Wave/Orange Money/PayPal côté serveur, Resend (e-mails), Twilio (SMS), `ADMIN_BOOTSTRAP_SECRET` pour le compte propriétaire initial.

## Open questions & assumptions

- Comportement runtime complet (migrations D1, worker Cloudflare en production) non encore validé.
- PHASE 4 : vérifier que le moteur de gouvernance évalue **toutes** les requêtes réelles des agents (pas seulement les simulations).
- E-mails en « mode aperçu » tant que Resend n'est pas configuré ; état réel des notifications (créées/envoyées/délivrées/échouées) à auditer en PHASE 7.
- TypeScript `^7.0.2` à surveiller au build.
- Étendue de la messagerie interne sécurisée client ↔ propriétaire à confirmer selon l'architecture.