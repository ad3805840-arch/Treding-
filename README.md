# Trading IA (DÉMO) — Gemini seul
Backend Node.js (aucune dépendance, Node ≥ 20) + page mobile. Aucun ordre n'est jamais exécuté par ce code.

## Fichiers
`server.js` (API) · `public/index.html` (interface) · `test.js` (tests) · `package.json`. Tout à la racine du dépôt, `index.html` dans `public/`.

## Variables d'environnement (obligatoires)
- `APP_PASSWORD` : mot de passe d'accès à l'appli (saisi dans le navigateur)
- `APP_SECRET` : phrase longue aléatoire, chiffre la clé Gemini sur disque (AES-256-GCM)
- `BRIDGE_TOKEN` : jeton du futur pont MT5 (sans lui, aucune donnée de marché n'est acceptée)
- facultatifs : `GEMINI_MODEL` (défaut gemini-2.5-flash), `DATA_DIR`

## Lancer / tester
`npm test` puis `APP_PASSWORD=... APP_SECRET=... BRIDGE_TOKEN=... npm start`, ouvrir http://localhost:3000 (Termux possible sur Android).

## Déploiement gratuit (NON vérifié — je n'avais pas accès à Internet)
Un hébergeur Node gratuit (ex. Render) convient en principe, mais vérifie toi-même : mise en veille après inactivité, disque souvent non persistant (la clé Gemini serait alors à ressaisir après chaque redémarrage), carte bancaire demandée ou non. Mets les 3 variables dans l'interface de l'hébergeur, jamais dans GitHub.

## Honnêteté : ce qui marche / ce qui manque
Opérationnel (testé avec Gemini SIMULÉ): enregistrer/tester/rejeter/retirer la clé, blocage sans clé testée, arrêt d'urgence, rejet sans données, 6 rôles Gemini avec blocage par l'agent risque (blocage aussi si sa réponse est illisible), journal.
Pas encore fait: **pont MT5** (un Expert Advisor MT5 sur un PC/VPS Windows qui POST les bougies vers `/api/mt5/candles` avec `x-bridge-token` — MT5 mobile et un serveur Linux gratuit ne peuvent pas le faire), identification par capture d'écran, positions/ordres, limites de perte appliquées (affichées seulement), multi-comptes. Les « agents » sont 6 rôles = 6 appels au même modèle Gemini, pas des intelligences indépendantes. Aucun gain n'est garanti.
