# Project memory

## Product intent & audience

- **NEXUS AI GATEWAY** : plateforme SaaS (React/Vite + Express + worker Cloudflare) — passerelle de sécurité pour agents IA : authentification, organisations, espace client, centre de contrôle propriétaire, abonnements/paiements, notifications, gouvernance.
- Deux espaces : client (dashboard, agents IA, approbations, journal de sécurité, abonnement, factures, clés API, intégrations, assistance, paramètres) et propriétaire (utilisateurs, organisations, tarifs, approbations, incidents, paramètres plateforme).
- Cible utilisateur : marché francophone (FCFA), exige un vrai produit commercialisable, pas une maquette.
- Client space strictement isolé : chaque client ne voit que ses propres données.

## Brand personality & voice

- Inspiration Apple : design épuré, animations discrètes, typographie élégante, excellente expérience mobile.
- Communication en français ; ton professionnel SaaS.

## Visual design & UX direction

- Tailwind via config Vite React ; 21 pages, composants réutilisables, contexte global, i18n (FR actif).
- Mobile-first obligatoire (Android) : navigation simple, menus adaptés, tableaux lisibles, boutons/formulaires adaptés, chargement rapide, messages d'erreur compréhensibles.
- Client API : gestion erreurs réseau et réponses non-JSON (pattern à préserver).

## Decisions, constraints & rationale

- **Méthode par phases imposée** (1 stabilité → 8 production) ; rapport attendu et accord explicite avant toute opération sensible (migration distante, déploiement, modification de secrets ou de comptes clients).
- **PHASE 1 validée** : correctif esbuild `^0.28.0` (incompatibilité avec Vite 8) confirmé ; compilation OK (~1 698 modules), typage OK, 45/45 tests passent, serveur démarre, `/api/health` OK (SQLite, 44 tables). Prochaine étape : PHASE 2 (auth, sécurité, base de données).
- Remarques non bloquantes : bundle JS principal volumineux (747 Ko) ; avertissement SQLite embarquée en local.
- **Passerelle de sécurité** : chaque requête d'agent doit être authentifiée, rattachée à une org, vérifiée par permissions, évaluée par règles configurables (limites financières, catégories, restrictions par agent), puis autorisée/bloquée/suspendue pour approbation humaine, et journalisée. Aucune exécution avant approbation.
- **Auth** : hachages de mots de passe, jamais de mots de passe en clair dans les journaux/admin ; pas de contournement de vérification de compte ; anti-force brute et RBAC déjà testés.
- **Tarifs de départ** : STARTER 5 000 FCFA/mois ; PRO 10 000 FCFA/mois (1 agent inclus) ; agent supplémentaire 2 000 FCFA/mois. Prévoir offres annuelles/Entreprise. Tarifs modifiables par le propriétaire.
- **Intégrations non simulées** : paiements (Wave, Orange Money, PayPal), e-mails, SMS — rien n'est actif tant que les fournisseurs/clés ne sont pas configurés et testés ; ne jamais considérer une capture d'écran comme preuve de paiement. Indiquer précisément ce qui manque.
- **Données** : pas de faux clients/revenus/paiements/témoignages affichés comme réels ; données de démo isolées si nécessaires ; dashboards sur données réelles uniquement.
- **Base/Cloudflare** : migrations non destructives, versionnées, documentées, testées ; pas de migration distante sans autorisation explicite ; ne pas toucher aux secrets ni à la production.
- Configs externes à prévoir (rien à faire maintenant) : clés Wave/Orange Money/PayPal côté serveur, Resend (e-mails), Twilio (SMS), `ADMIN_BOOTSTRAP_SECRET` pour le compte propriétaire initial.

## Open questions & assumptions

- Comportement runtime complet (migrations D1, worker Cloudflare en production) non encore validé.
- Vérifier en PHASE 2+ que la passerelle évalue toutes les requêtes réelles des agents (pas seulement les simulations) ; TypeScript `^7.0.2` à surveiller au build.
- Étendue de la messagerie interne sécurisée entre client et propriétaire à confirmer selon l'architecture.
- État réel des notifications (créées/envoyées/délivrées/échouées) et du mode aperçu e-mail à auditer en PHASE 7.