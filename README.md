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
- Aucun autre service.

## Démarrage local

```
docker compose up -d
npm install
npm run db:push
npm run db:seed
npm run dev
```

Ouvrir http://localhost:4000 → redirection vers /login (identifiant/mot de passe admin via `.env`).

Brique A3 (synchro Zoho) : renseigner dans `.env` les trois variables
`ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` (Self Client Zoho EU —
cf. `.env.example`, jamais de vraies valeurs committées).

## Briques

- **A0 FAITE** : socle + login « administrateur » + CI
- **A1 FAITE** : modèle Prisma complet + 3 listes + dataset démo (Lesbats, BGI, Gonnachon)
- A2 : import Excel requalifié → écriture Zoho (couvert hors plateforme par le workflow Mistral
  `import-carbonstop-deals` ; l'Excel devient inutile une fois le CRM à jour)
- **A3 FAITE** : synchro tampon Zoho — bouton « Synchroniser » (accueil + Tampon Zoho) :
  lit les Deals balisés « Carbon-Stop » du pipeline « Refinancement », upsert idempotent par
  `zohoDealId` (jamais de suppression), badge MAJ Zoho + analyse obsolète sur modification,
  journalisation AuditLog `SYNC_TAMPON`. Le champ « Financeur (organismes) » de Zoho est
  importé dans `Affaire.financeur` (colonne « Financeur » du tampon + fiche affaire) ; il
  devra figurer dans le payload d'envoi au jeu (brique A5) pour l'affichage frontoffice.
  ⚠ Après `git pull` : `npm run db:push` requis (nouvelle colonne `Affaire.financeur`).
- A4 : due diligence IA (agent-bénéficiaires + Pappers, 8 postes, note entière /20)
- A5 : sélection manuelle + « Envoyer au jeu » (GamePushLog idempotent)
- A6 : critères modulables + durcissement
- A7 : dataset démo (Lesbats, BGI, Gonnachon)
