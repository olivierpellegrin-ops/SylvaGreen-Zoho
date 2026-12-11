# Déploiement production (Vercel + Neon dédiée) — brique C9

Décisions D4/D5 : le back-office est déployé sur Vercel (d'abord un domaine
`*.vercel.app`, à terme `club.sylvagreen-capital.fr/affaires`), avec une base
Neon DÉDIÉE au back-office, qui sera lue aussi par le jeu et l'app smartphone
en mode actif. Pour l'onglet Clubs, le BO écrit DIRECTEMENT dans la base du
jeu (D-CLB0b) : en production, `GAME_DATABASE_URL` pointe la base Neon DU JEU.

Rappel règle chantier : **aucun secret réel dans le repo** — tout vit dans les
variables Vercel (cf. `docs/SECRETS.md`).

## 1. Base Neon dédiée du back-office

1. [console.neon.com](https://console.neon.com) → **New Project**, région UE
   (non modifiable après création), par ex. « sylvagreen-zoho ».
2. Récupérer la connection string du rôle par défaut :
   `postgresql://…@…neon.tech/zoho_backoffice?sslmode=require`
   → ce sera `DATABASE_URL` en production.

## 2. Projet Vercel

1. [vercel.com](https://vercel.com) → **Add New… Project** → importer
   `olivierpellegrin-ops/SylvaGreen-Zoho` (Framework Next.js, pas de root
   directory). Chaque push sur `main` redéploie.
2. Variables d'environnement (Production, et Preview si tu veux tester
   les branches) :

| Variable | Valeur en production |
|---|---|
| `DATABASE_URL` | connection string de la base Neon **dédiée** (étape 1) |
| `GAME_DATABASE_URL` | connection string de la base Neon **du jeu** (lecture/écriture) |
| `AUTH_SECRET` | chaîne aléatoire 32+ caractères, **différente** du local |
| `APP_BASE_URL` | `https://<projet>.vercel.app` puis `https://club.sylvagreen-capital.fr/affaires` |
| `ADMIN_USER` | `administrateur` |
| `ADMIN_PASSWORD` | mot de passe fort (jamais dans le repo) |
| `ZOHO_CLIENT_ID` / `ZOHO_CLIENT_SECRET` | paire Self Client (api-console.zoho.com) |
| `ZOHO_REFRESH_TOKEN` | refresh token **échangé** (scope deals + accounts + contacts, cf. SECRETS.md) |
| `PAPPERS_API_KEY` | clé Pappers (due diligence) |
| `MISTRAL_API_KEY` | clé API Mistral du back-office (agent-bénéficiaires) |
| `MISTRAL_MODEL` | `mistral-large-latest` (optionnel) |

3. Déployer. Le build ne requiert **aucune** de ces variables (pages
   dynamiques ; la CI GitHub construit déjà avec des URL factices).

## 3. Schéma et données de la base dédiée

Depuis un clone du repo, avec un `.env` dont `DATABASE_URL` pointe la base
Neon dédiée :

```powershell
npm install
npm run db:push   # tables du back-office (Affaire, DueDiligence, GamePushLog,
                  # CriteriaConfig, AuditLog, JoueurPushLog)
```

`npm run db:seed` est idempotent, mais il a été remplacé par les données
réelles en A7 : sur une base de production, préférer partir **vierge** et
laisser la synchro Zoho remplir le tampon (bouton « Synchroniser »).

⚠️ Ne **jamais** lancer `prisma db push --schema prisma/jeu.prisma` : le
schéma du jeu (`prisma/jeu.prisma`) est LECTURE SEULE côté back-office ; la
base du jeu est poussée par le repo du jeu.

## 4. Branchement à la base du jeu

1. Dans le projet Neon **du jeu** : créer (ou réutiliser) un rôle avec droits
   lecture/écriture, récupérer sa connection string.
2. La poser comme `GAME_DATABASE_URL` dans Vercel.
3. Les tables clubs doivent exister côté jeu (`npm run db:push` du repo
   sylvagreen-club-v3, brique C1 v3.6.0) : Club, ClubAffaire, JoueurPotentiel,
   ClubMembre, ClubSession.

## 5. Premier essai

1. Ouvrir `https://<projet>.vercel.app/affaires` → login administrateur.
2. Accueil : la carte des clubs lit la base du jeu (sinon l'encadré « Base du
   jeu non joignable » s'affiche avec le détail de l'erreur).
3. Affaires → Tampon Zoho → « Synchroniser » : les affaires balisées
   Carbon-Stop doivent remonter (le refresh token doit couvrir
   deals + accounts + contacts, cf. SECRETS.md).
4. Due diligence : vérifier `PAPPERS_API_KEY` et `MISTRAL_API_KEY` sur 1-2
   affaires avant de lancer les 20.

## 6. Domaine (à terme, D4)

`club.sylvagreen-capital.fr/affaires` : ajouter le domaine dans Vercel puis
créer le CNAME chez le registrar. Le `*.vercel.app` suffit à débloquer la
recette et le mode actif.
