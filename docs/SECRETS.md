# Secrets et environnement

Règle chantier : **aucun secret réel dans le repo ni en base**. Tout vit dans les variables
d'environnement (local `.env` non committé, secrets Vercel en production).

| Variable | Rôle | Brique |
|---|---|---|
| `DATABASE_URL` | PostgreSQL (Neon dédié en prod, Docker 5434 en local) | A0 |
| `AUTH_SECRET` | Session JWT Auth.js | A0 |
| `APP_BASE_URL` | URL de base (club.sylvagreen-capital.fr/affaires à terme) | A0 |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Login unique « administrateur » | A0 |
| `ZOHO_CLIENT_ID` / `ZOHO_CLIENT_SECRET` / `ZOHO_REFRESH_TOKEN` | OAuth Zoho CRM EU v8 (api-console.zoho.com, Self Client) | A3 |
| `PAPPERS_API_KEY` | API Pappers (finances via /entreprise) | A4 |
| `MISTRAL_API_KEY` / `MISTRAL_MODEL` | Agent-bénéficiaires (due diligence IA, mistral-large-latest par défaut) | A4 |
| `GAME_DATABASE_URL` | Base Prisma DU JEU (onglet Clubs, D-CLB0b : lecture directe, aucune sync) | C2 |
| `GAME_PUSH_URL` / `GAME_PUSH_SECRET` | Jonction affaires : endpoint /api/game-push du jeu + secret partagé (MÊME valeur que GAME_PUSH_SECRET côté jeu) | G1 |

En production : variables Vercel, jamais dans le repo. Guide complet dans
`docs/DEPLOIEMENT.md` (brique C9).

Notes :
- Le refresh token Zoho n'expire pas tant qu'il n'est pas révoqué ; ne le régénérer que pour un
  nouveau scope. Le bac à sable interdit `npm install` : la CI GitHub Actions est le seul
  validateur de build, prévoir un cycle push → CI → correctif.
