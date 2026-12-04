# SylvaGreen-Zoho — Back-office « Gestion des affaires »

Plateforme web SylvaGreen Capital : transformation des affaires Zoho CRM (balise « Carbon-Stop »,
base commune SylvaGreen Conseils) en affaires « prêtes à simuler » pour le jeu SylvaGreen Club,
avec due diligence IA notée /20 (agent-bénéficiaires + Pappers).

- Spécification v1.1 : canvas « Spécification : Back-office Gestion des affaires (SylvaGreen Capital) v1.1 »
- Maquettes BOA-0 à BOA-8 : canvas « Maquettes : Back-office Gestion des affaires (BOA-0 à BOA-8) v1.1 »
- Grille 8 critères /20 : canvas « Grille de notation due diligence »
- URL cible : club.sylvagreen-capital.fr/affaires (d'abord sylvagreen-club-v2.vercel.app/affaires)
- Login unique « administrateur » (Auth.js Credentials, aucune inscription publique)

## Stack

Next.js 15 App Router + TypeScript strict, Prisma + PostgreSQL 17 (Docker), Zod, Auth.js v5,
CI GitHub Actions (prisma generate + typecheck + build).

## Ports locaux (non standard, règle chantier)

- Next.js : **4000**
- PostgreSQL : **5434**
- Aucun autre service en A0.

## Démarrage local

```
docker compose up -d
npm install
npm run db:push
npm run dev
```

Ouvrir http://localhost:4000 → redirection vers /login (identifiant/mot de passe admin via `.env`).

## Briques

- **A0 (cette brique)** : socle + login « administrateur » + CI
- A1 : modèle Prisma complet + 3 listes squelette (démo Lesbats, BGI, Gonnachon)
- A2 : import Excel requalifié → écriture Zoho via API
- A3 : synchro tampon Zoho (balise « Carbon-Stop », badge MAJ Zoho)
- A4 : due diligence IA (agent-bénéficiaires + Pappers, 8 postes, note entière /20)
- A5 : sélection manuelle + « Envoyer au jeu » (GamePushLog idempotent)
- A6 : critères modulables + durcissement
- A7 : dataset démo (Lesbats, BGI, Gonnachon)
