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
- Aucun autre service. L'onglet « Clubs » lit une base EXTERNE : celle du jeu
  SylvaGreen Club (repo `sylvagreen-club-v3`, port 5433) via `GAME_DATABASE_URL` —
  elle doit tourner, mais n'est pas gérée par le docker-compose de ce repo.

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

Onglet « Clubs » (D-CLB0b) : renseigner `GAME_DATABASE_URL` dans `.env` (base Prisma
du jeu SylvaGreen Club — localement `postgresql://sgc:sgc-dev@localhost:5433/sylvagreen_club`,
la stack du jeu doit tourner sur 5433). Sans cette variable, l'onglet affiche un
message « base du jeu non joignable », le reste du BO fonctionne.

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
  figure dans le payload d'envoi au jeu (brique A5) pour l'affichage frontoffice.
  **Contrôle de complétude (A3-bis)** : la synchro lit AUSSI le SIREN du compte (champ
  SIRET) en même temps que la région (Billing_State, même requête) ; une affaire sans
  SIREN ou sans région est INCOMPLÈTE : badge rouge dans le tampon + signal dans la
  fiche + écartée du sélecteur de due diligence (message listant les écartées) +
  décompte dans la pastille de synchro. Réparation : compléter la fiche du compte dans
  Zoho puis cliquer « Synchroniser » (mise à jour des affaires existantes, Zoho reste
  la source de vérité unique, aucune édition locale). Aucune migration.
  ⚠ Après `git pull` : `npm run db:push` requis (nouvelle colonne `Affaire.financeur`).
- **A4 FAITE** : due diligence IA — agent-bénéficiaires **embarqué** (`lib/diligence.ts` :
  system prompt Mistral dédié, mission affaire UNIQUEMENT, jamais le profil investisseur, D3 ;
  8 postes pondérés, note entière /20 = somme recalculée, aucun chiffre inventé ; appel
  à effort de raisonnement « low » (génération brève et fiable, sinon un dossier
  pauvre faisait dériver le temps de réflexion et la réponse arrivait coupée)
  + parsing durci + UNE relance automatique en cas de réponse coupée) ;
  fiche Pappers `/entreprise` + scoring non financier avec **repli sans scoring** si les
  crédits sont épuisés (`lib/pappers.ts`) ; lecture du compte Zoho bénéficiaire
  (`chercherCompte` : SIREN champ SIRET + région Billing_State) ; stockage `DueDiligence`
  + passage ANALYSEE + région/SIREN écrits sur l'affaire ; écran BOA-4 : sélecteur
  d'affaires + bouton avec état d'attente + progression EN DIRECT : le
  lancement passe par la route API /api/lancer-analyse (PLUS de <form
  action> : une action serveur en vol figeait la page) ; AU CLIC le panneau
  se remet à zéro immédiatement côté client (setState direct dans le clic :
  badges « En attente », barre à 0 qui pulse), puis une sonde fetch() toutes
  les 2 s vers /api/analyse-en-cours lit la ligne AuditLog ANALYSE mise à jour
  étape par étape (Zoho, Pappers, agent, rapport) — les badges et la barre
  avancent en direct SANS dépendre du rendu serveur, et à la fin (ligne close)
  le client rafraîchit lui-même les listes ; AutoRefresh ne sert qu'au
  rechargement de page pendant un vol ; le sélecteur est contrôlé
  (AffaireSelect) et suit la tête des candidats : à la fin d'une analyse il
  pointe IMMÉDIATEMENT l'affaire suivante DANS L'ORDRE DE LA LISTE (avance
  optimiste dès la fermeture de la ligne d'audit, sans attendre le
  rafraîchissement serveur, y compris pour une Nième affaire choisie
  manuellement), et une
  affaire analysée saine QUITTE le sélecteur (relance uniquement via MAJ Zoho
  puis Synchroniser, qui la rend obsolète) ; quand plus AUCUNE affaire n'est
  sélectionnable, le sélecteur affiche « Aucune affaire à analyser » et le panneau
  passe en état PROPRE « en attente d'une nouvelle affaire » : aucun ancien
  historique (échec ou note d'une analyse passée) ne reste affiché tant qu'il
  n'y a rien à analyser (le résultat d'une analyse qui vient de finir reste
  affiché jusqu'au changement d'écran) ; nouvelle analyse bloquée pendant
  un vol (refus côté route API également).
  Env en plus : `PAPPERS_API_KEY` (dashboard pappers.fr ; ~31 crédits/affaire avec scoring,
  1 sans) + `MISTRAL_API_KEY` (console.mistral.ai, clé dédiée back-office) +
  `MISTRAL_MODEL` optionnel (défaut mistral-large-latest).
  ⚠ Le refresh token Zoho doit aussi couvrir les comptes : régénérer un code avec le scope
  `ZohoCRM.modules.deals.ALL,ZohoCRM.modules.accounts.READ` puis l'ÉCHANGER (jamais le
  coller tel quel). Aucune dépendance, aucun changement de schéma : `git pull` + `npm run dev`.
- **A5 FAITE** : sélection manuelle + envoi au jeu — boutons « Sélectionner » (Affaires
  notées, passage SELECTIONNEE), « Retirer » (Affaires à simuler, retour ANALYSEE
  réversible, note conservée, aucune suppression) et « Envoyer au jeu » (BOA-7) : un
  `GamePushLog` par affaire, idempotent par unicité (affaireId unique + zohoDealId dans le
  payload) ; une affaire déjà envoyée n'est jamais re-poussée (payload historique
  intangible), une ENVOYEE ne peut plus être retirée. Contrat payload (`lib/jeu.ts`) :
  `zohoDealId`, `name`, `beneficiary`, `region`, `financeur`, `credibilityNote`,
  `description`, `synthese`, `produit`, `montantEuros`, `dureeMois`, `triPct` (champs
  inconnus = null, complétés côté jeu). Journalisation AuditLog `SELECTION` et `ENVOI_JEU`,
  succès comme échec. Aucune dépendance, aucun changement de schéma :
  `git pull` + `npm run dev`.
- **C0 FAITE (brique « Clubs investisseurs », spec v3.1 §3)** : enrichissement du contrat
  GamePushLog avec l'identité géographique du compte bénéficiaire — `departement`
  (2 premiers caractères du Billing_Code, fallback Account_Site), `ville` (Billing_City),
  `gps` (`"lat,lng"` depuis Billing_Latitude/Billing_Longitude). Nouvelles colonnes
  `Affaire.departement` / `ville` / `gps` alimentées à la synchro (lecture élargie du
  compte, toujours silencieusement tolérante). Contrôle de complétude A3-bis ÉTENDU :
  une affaire sans département est INCOMPLÈTE au même titre que sans SIREN ou sans
  région (le dept est la maille des clubs) ; ville et gps restent indicatifs (gps non
  bloquant : la carte CLB-1 mettra un marqueur au centre du dept si absent). Écran
  d'envoi : colonnes dept/ville ajoutées à la table des charges utiles.
  ⚠ Après `git pull` : `npm run db:push` requis (3 nouvelles colonnes `Affaire`), puis
  re-cliquer « Synchroniser » pour remplir le dept depuis les comptes.
- **C2 FAITE (brique « Clubs investisseurs », spec v3.1 §7/§9 — D-CLB0b)** : onglet
  « Clubs » (écran CLB-1 « Carte des clubs ») dans la navigation du BO Zoho, qui est
  le back-office ADMINISTRATEUR des clubs — le BO du jeu reste strictement animateur.
  Carte de France des 96 départements (dataset `lib/departements.ts`, contiguïté
  R-CLB-1), marqueurs clubs (ANIMÉ plein / PROSPECT creux + année visée), affaires du
  stock (losange + note /20) et joueurs du tampon (points bleus), KPIs, segments
  Mode (simulation | actif) et Horizon (aujourd'hui | fin 2027), panneau latéral par
  département. LECTURE SEULE : les actions d'affectation (fiches CLB-2/CLB-3)
  arrivent avec la brique C3. Les données sont lues DIRECTEMENT dans la base
  Prisma du jeu : second client Prisma (`prisma/jeu.prisma` + `lib/dbJeu.ts`,
  sous-ensemble des modèles du jeu repris à l'identique) sur `GAME_DATABASE_URL`.
  ⚠ Après `git pull` : renseigner `GAME_DATABASE_URL` dans `.env` (cf. `.env.example`
  — localement la stack SylvaGreen Club sur 5433), puis `npx prisma generate
  --schema prisma/jeu.prisma` (ou `npm install`, postinstall le fait). Ne JAMAIS
  lancer `prisma db push --schema prisma/jeu.prisma` : la base du jeu appartient au jeu.
- **C3 FAITE (brique « Clubs investisseurs », spec v3.1 §7/§8/§9 — D-CLB0b)** : fiches
  CLB-2 (département, `/clubs/dept/[code]`) et CLB-3 (club, `/clubs/club/[id]`)
  ouvertes depuis le panneau latéral de la carte. Actions serveur
  (`app/clubs/actions.ts`, écritures dans la base du jeu via `prismaJeu`) :
  **créer un club** (naît PROSPECT, §7 étape 3), **éditer un club** (ville, année
  visée, statut PROSPECT/ANIME/ARCHIVE), **affecter une affaire** au club
  (portée DÉDUITE de la géographie R-CLB-1 via `porteeEntre` — LOCALE = même
  dept, VOISINAGE = limitrophes, NATIONALE = le reste ; idempotence R-CLB-4
  par upsert sur `@@unique([clubId, affaireId, mode])` ; mode SIMULATION,
  la bascule actif est un changement de JeuMode, spec §10) et **retirer une
  affectation** (réversible tant qu'aucune session n'a consommé — garde posée en C4).
  CLB-2 : trois volets (Clubs avec création, Affaires du dept avec
  Affecter/Retirer par club + affectations croisées hors dept, Joueurs du
  tampon en lecture seule — rattachement en C6). CLB-3 : identité + édition,
  affaires affectées triées portée puis note /20, affectation depuis le stock
  (portée en préfixe d'option), membres et sessions en consultation (rendus
  actionnables par C4/C6).
  La carte CLB-1 mène aux fiches (lien « Fiche département », clubs cliquables).
  Aucun changement de schéma : `git pull` puis `npm run dev` suffisent.
- **C5 FAITE (brique « Clubs investisseurs », spec v3.1 §4 — flux n°2 « Joueurs »)** :
  bouton **« Envoyer les investisseurs au jeu »** sur l'écran BOA-7 (à côté de l'envoi
  d'affaires), qui lit les contacts balisés **« Club Investisseur »** du CRM et alimente
  le tampon `JoueurPotentiel` DE LA BASE DU JEU — écriture directe via le second client
  Prisma (`prismaJeu`), aucune sync, aucun HTTP (D-CLB0b).
  **La balise côté CRM (seule modification Zoho du flux, posée à la main)** : dans le
  CRM, liste Contacts → colonne Balises → ajouter « Club Investisseur » sur chaque
  personne candidate à jouer / investir via un club SylvaGreen. Elle sera demain posée
  automatiquement par la prospection réseaux sociaux (leads par département) ; les
  LEADS balisés suivront ce même mécanique plus tard.
  **Champs lus sur le contact** (payload `JoueurPushLog`) : `zohoContactId` (idempotence
  par unicité), `nom`/`prenom`, `email` (clé de rapprochement avec le compte Player du
  jeu), `departement` (2 premiers caractères du `Mailing_Zip`, validé INSEE — Corse
  20xxx = à compléter), `ville` (`Mailing_City`), `region` (`Mailing_State`), `source`
  (`Lead_Source`, traçabilité prospection).
  **Règles R-CLB-7** : un contact re-poussé MET À JOUR sa fiche sans dupliquer ni
  casser le rattachement, et un joueur n'est JAMAIS supprimé ; le statut du tampon
  (DISPONIBLE/AFFECTE/ECARTE) et les rattachements (ClubMembre) ne sont jamais touchés.
  Un contact SANS EMAIL est ignoré (aucune clé de rapprochement) ; un contact SANS DEPT
  part avec dept null — badge « à compléter dans Zoho » à l'écran, inaffectable en mode
  actif (R-CLB-6). Un email déjà porté par un autre contact écarte ce contact du flux
  (contrainte @unique), compté, sans arrêter l'envoi.
  **Côté BO** : table `JoueurPushLog` (journal du contrat, dernier payload par contact,
  idempotence zohoContactId) + `AuditLog ENVOI_JOUEURS` (meta : totaux, créés, mis à
  jour, sansEmail, sansDept, conflits) + tableau des investisseurs déjà envoyés sur
  BOA-7. Les joueurs poussés apparaissent aussitôt sur la carte CLB-1 (points bleus).
  ⚠ Après `git pull` : `npm run db:push` requis (nouvelle table `JoueurPushLog` +
  valeur d'énum `AuditAction.ENVOI_JOUEURS`), la base DU JEU n'a rien à migrer
  (`prisma/jeu.prisma` est inchangé, ne JAMAIS y lancer db push).
- **C6 FAITE (brique « Clubs investisseurs », spec v3.1 §7/§9 — écrans CLB-4/5/6)** :
  gestion des joueurs du tampon et de leur rattachement aux clubs, dans le BO Zoho
  (D-CLB0b, écritures via `prismaJeu` sur les tables posées en C1 — AUCUNE migration).
  **Sous-navigation 2 couches** (`components/bo/ClubsTabs.tsx`, sur tous les écrans
  clubs) : Carte (CLB-1) / Tampon joueurs (CLB-4) / Console (CLB-6) ; les fiches
  CLB-2/3/5 restent des détours.
  **CLB-4 « Tampon joueurs »** (`app/clubs/joueurs/page.tsx`) : liste complète du tampon
  avec KPI (tampon, disponibles, membres rattachés, invitations, KYC=0 en attente de
  C8), filtres GET (département, région, source, statut), colonnes club/KYC et actions
  par ligne — UNE SEULE form englobante : chaque bouton porte son `formAction` (seul le
  bouton cliqué envoie son `name="cible"`), les cases cochée alimentent les actions
  groupées « Rattacher la sélection » / « Écarter la sélection » (best-effort). Un
  joueur sans département affiche « à compléter Zoho » et n'est pas rattachable.
  **CLB-5 « Fiche joueur »** (`app/clubs/joueurs/[id]/page.tsx`) : parcours en 4 étapes
  (tampon → membre du club → joueur inscrit → investisseur identifié/KYC à venir C8),
  rattachement principal + invitations vers d'autres clubs + Écarter/Restaurer,
  complétude du profil, bandeau barrière du mode actif (R-CLB-10), **rapprochement
  email** avec le compte `User` DU JEU (lecture seule stricte : espace investisseur
  créé/attendu, sessions jouées via `Membership`/`Position`), bouton relance désactivé
  (l'envoi d'emails arrive en C10), note vitrine régionale (CLB-V en C8).
  **CLB-6 « Console des clubs »** (`app/clubs/console/page.tsx`) : une clubcard par
  club — affaires affectées avec pill de portée et badge FÉDÉRÉE, ajout depuis le stock
  (tri LOCALE → VOISINAGE → NATIONALE, actions C3 réutilisées), membres et invitations
  avec Retirer/Annuler, pool du tampon du dept avec « + Rattacher » — plus la fedbox
  des affaires NATIONALE partagées par ≥2 clubs (R-CLB-9, la souscription partagée
  arrive en C7).
  **Actions serveur** (`app/clubs/joueurs/actions.ts`, pattern C3 : void + throw) :
  `rattacherJoueur` (R-CLB-6 : UN club principal, club du dept par défaut = premier
  ANIME sinon premier non archivé ; refus si déjà principal ailleurs, si joueur ECARTE
  ou club ARCHIVE ; une invitation en attente devient rattachement principal),
  `rattacherSelection`, `retirerRattachement` (recalcul DISPONIBLE si plus aucun
  membre), `inviterJoueur` (R-CLB-8 : ClubMembre INVITE non principal, idempotent,
  AUCUN email — brique C10), `annulerInvitation`, `ecarterJoueur` (R-CLB-7 : statut
  ECARTE + retrait des rattachements, la fiche n'est JAMAIS supprimée),
  `ecarterSelection`, `restaurerJoueur`. Le volet Joueurs de CLB-2 devient actionnable
  (Rattacher à {club du dept} / Retirer / Écarter / Restaurer + lien fiche) et CLB-3
  gagne « Rattacher un joueur du tampon → » vers CLB-4 filtré sur le dept.
  **Schéma** : `prisma/jeu.prisma` gagne les enums `Role`/`PositionStatus` et les
  modèles LECTURE SEULE `User`/`Membership`/Position (rapprochement email, §5) —
  copie conforme du schéma du jeu (repo sylvagreen-club-v3), ne JAMAIS y lancer
  db push. Aucune migration des deux bases ; le client se régénère seul (postinstall
  double `prisma generate`) : `git pull` + `npm run dev` suffisent.
- **C4 FAITE (brique « Clubs investisseurs », spec v3.1 §5/§7 étape 6 — branchement
  chantier 2 : club à la création de session, catalogue pré-rempli)** : le BO crée la
  session d'un club et pré-remplit son catalogue depuis les affaires affectées
  (D-CLB0b, écritures via `prismaJeu` sur les tables du jeu — AUCUNE migration).
  **Action `creerSession`** (`app/clubs/actions.ts`, pattern C3 : void + throw,
  transaction interactive) : garde « au moins une affaire PRÊTE affectée » (statut
  READY + type, montant, durée et note /20 saisis — même garde que « Simuler dans ce
  club » côté jeu), création de la session (code d'invitation unique à 6 chiffres,
  région du département, ouverte), 5 jalons T0-T4 (pattern seed du jeu : sans jalons
  le FO croirait la partie terminée), puis copie CONFORME de `simulateReadyDealAction`
  pour chaque affaire PRÊTE — `Deal` (status OPEN/PROGRAMMED selon `appearAtStep`,
  `readyDealId` de traçabilité, région), échéancier standard recalculé par
  `lib/engine/` (copie conforme du module pur du jeu, ne jamais diverger),
  `ScheduleEntry`, script d'événements recopié via zod (items invalides ignorés,
  jamais révélés avant leur mois d'ancrage, `.array().max(5)` côté jeu). Un club
  PROSPECT passe ANIME à sa première session (§7-3) ; l'affectation n'est jamais
  destructive (§5) : la session COPIE, le stock et l'affectation restent.
  **Garde de consommation R-CLB-4** (reportée de C3) : `retirerAffectation` refuse
  le retrait dès qu'une session du club a copié l'affaire (`Deal.readyDealId` dans
  une session du club) — l'historique des parties est intangible.
  **Fiche club CLB-3** : le volet Sessions liste toutes les sessions (code
  d'invitation, ouverte/clôturée, nombre d'affaires au catalogue), mini-form
  « Nouvelle session » (nom suggéré `Club · Session n+1`, masquée si club archivé)
  et pills PRÊTE / à compléter sur les affaires affectées. L'envoi du code aux
  membres et l'animation côté Player arrivent avec la brique C10.
  **Schéma** : `prisma/jeu.prisma` gagne les enums `RiskProfile`/`DealStatus`/
  `SchedulePhase`/`GameEventType`/`ScheduleTransformation`/`SessionStepStatus` et
  les modèles `Deal`/`ScheduleEntry`/`GameEvent`/`SessionStep` — copie conforme du
  schéma du jeu, SANS les relations vers les tables non déclarées ici (sessionId /
  dealId restent des colonnes simples), ne JAMAIS y lancer db push. `lib/engine/
  types.ts` et `lib/engine/schedule.ts` : copies conformes du jeu. Après `git
  pull` : `npm install` requis (le postinstall double `prisma generate` régénère le
  client du jeu avec les nouveaux modèles), puis `npm run dev`.
- **C7 FAITE (brique « Clubs investisseurs », spec v3.1 §8bis — préparation du mode
  actif)** : affaires FÉDÉRÉES (R-CLB-9) et tampon des ANIMATEURS potentiels
  (R-CLB-11), sur les tables posées côté jeu en v3.8.0. **Schéma**
  (`prisma/jeu.prisma`, copie conforme du schéma du jeu, AUCUNE migration, JAMAIS
  de db push) : enum `AnimateurStatut`, `Club.animateurId` (clé simple SANS
  relation : le tampon vit sa vie sans jamais réécrire le club ; null = club sans
  animateur, en alerte sur ADM-1), `ClubAffaire.federee` (drapeau d'une NATIONALE
  confirmée), modèles `AnimateurPotentiel` (`zohoContactId` posé dès maintenant
  pour le flux Zoho n°3 « Animateur Club » livré en C9 : idempotence en une
  seule migration) et `Souscription` (base UNIQUE des souscriptions multi-clubs,
  une ligne par joueur × affaire, écrite par le jeu en mode actif et LUE ici).
  **Flag fédérée (R-CLB-9)** : `affecterAffaire` lit la case « fédérée » du pool
  de la console — garde stricte : une fédérée est une NATIONALE confirmée (refus
  explicite sur LOCALE/VOISINAGE, le drapeau suit la case au re-affectage). La
  fedbox passe au DRAPEAU (plus d'heuristique NATIONALE + 2 clubs) et affiche le
  taux de remplissage GLOBAL de chaque affaire fédérée (« souscrit X € / cible
  Y € (Z %) », lu par `souscription.groupBy` — 0,00 € en simulation : le jeu
  n'écrit cette table qu'en mode actif, le club n'est qu'un canal d'entrée).
  **Animateurs (R-CLB-11, D-CLB3, écrans ADM-1/ADM-2)** : `app/clubs/animateurs/`
  (actions + liste + fiche). UN SEUL animateur par club, un animateur peut porter
  plusieurs clubs ; le remplacement change la colonne `club.animateurId` sans
  rien détruire (l'historique des sessions reste intact), l'ancien repasse
  DISPONIBLE s'il n'anime plus rien, le nouveau passe EN POSTE (statuts
  automatiques). JAMAIS supprimé : « Écarter » pose ECARTE sans toucher aux clubs
  animés, « Restaurer » ramène DISPONIBLE. L'email est unique dès la saisie
  manuelle (login du futur BO animateur, C10). ADM-1 (onglet « Animateurs ») :
  KPIs (en poste, disponibles, écartés, clubs sans animateur), alerte des clubs
  actifs sans animateur, une ligne par candidat (territoire, clubs animés,
  disponibilité), affectation à un club libre, saisie manuelle (nom, email, dept
  parmi les 96, disponibilité). ADM-2 : fiche candidat, clubs animés avec pour
  chacun la dernière session et son code d'invitation, retrait club par club,
  affectation à un autre club libre, écarter/restaurer. Le code d'activation du
  club (§8-ter) et la connexion BO animateur arrivent avec la brique C10.
  **Fiche club CLB-3** : ligne animateur (lien ADM-2, pill de statut) ou « sans
  animateur, en alerte sur ADM-1 », form de remplacement (tampon non écarté) et
  bouton de retrait, masqués si club archivé. **CSS** : une seule classe neuve
  `.clb-pill-poste` (EN POSTE), le reste réutilise les tokens communs. Après
  `git pull` : `npm install` requis (double `prisma generate` : le client du jeu
  gagne `AnimateurPotentiel`/`Souscription`), puis `npm run dev`. Côté jeu
  (v3.8.0) : `git pull` + `npm install` + `npm run db:push` + `npm run db:seed`
  (3 animateurs de démo dont Chastang, EN_POSTE sur le club Corrèze).
- **C8 FAITE (brique « Clubs investisseurs », spec v3.1 §9/§8 — vitrine régionale
  et KYC)** : parcours KYC du joueur (R-CLB-10, D-CLB7) sur les champs posés côté
  jeu en v3.9.0. **Schéma** (`prisma/jeu.prisma`, copie conforme, AUCUNE migration,
  JAMAIS de db push) : enum `KycStatut` (A_COMPLETER/SOUMIS/VALIDE) et champs
  `kycStatut`/`kycIban`/`kycSoumisAt`/`kycValideAt` sur `User` (l'IBAN reste un IBAN
  de simulation tant que le prestataire externe n'est pas branché). **Action**
  `validerKycJoueur` (joueurs/actions.ts) : l'administrateur confirme la transition
  SOUMIS → VALIDE du compte User rapproché par email (§5), `kycValideAt` posé,
  idempotent, refus explicite si le compte n'existe pas ou si le KYC n'est pas
  SOUMIS (stub prestataire en commentaire). **Fiche CLB-5** : étape 4 du stepper et
  ligne KYC/IBAN réelles (statut, dates de soumission/validation), bouton « Valider
  le KYC » quand le joueur a soumis, bandeau R-CLB-10 réel (condition de CE joueur,
  pas de compte → compte à créer). **KPI KYC réel** sur CLB-4 et CLB-6 (compteur
  partagé JoueursKpis) : joueurs du tampon dont le compte rapproché par email a un
  KYC VALIDÉ ; colonne KYC de CLB-4 réelle (pill VALIDÉ/SOUMIS, « à compléter »,
  « — » sans compte rapproché). La vitrine régionale CLB-V (spec §9) est livrée
  CÔTÉ JEU (page Vitrine du front-office, v3.9.0) : le BO n'en porte pas d'écran,
  il lit les mêmes données (note dans ClubsTabs et fiche CLB-5). Après `git pull` :
  `npm install` requis (double `prisma generate` : le client du jeu gagne
  `KycStatut` et les champs `kyc*` de `User`), puis `npm run dev`. Côté jeu
  (v3.9.0) : `git pull` + `npm install` + `npm run db:push` + `npm run dev` (PAS de
  re-seed : le KYC naît A_COMPLETER).
- **NAV 2 COUCHES + FIX CLB-4 FAITES (10/12)** : la navigation adopte la structure
  deux couches de la maquette « BO Zoho fusionné avec la carte » (v3.1bis). Première
  couche `BoHeader` réduite à **Accueil** (BOA-1, /affaires, actif sur cet écran
  seul) · **Affaires** (/affaires/tampon, actif sur toutes les pages /affaires/*) ·
  **Clubs** (/clubs, actif sur /clubs*) · Déconnexion. Seconde couche
  **`components/bo/AffairesTabs.tsx`** (NOUVEAU, composant serveur pur, même contrat
  que ClubsTabs et même style `.clb-subtabs` réutilisé, ZÉRO CSS neuf), inséré sous
  le `bo-frame` des 6 écrans du flux : Tampon Zoho (BOA-2) · Due Diligence (BOA-4) ·
  Affaires notées (BOA-5) · Affaires à simuler (BOA-6) · Envoi (BOA-7) · Critères
  (BOA-8) — libellés de la maquette. Correctif CLB-4 (PR #9) de l'erreur console
  React « Cannot specify a 'name' prop for a button that specifies a function as a
  formAction » : en React 19 le `name` d'un bouton `formAction={serverAction}` est
  ÉCRASÉ par l'encodage de l'action, la paire `cible`/`value` des boutons de ligne
  n'était pas transmise. Fix : un `<form>` par ligne de la cellule Actions (champs
  cachés `cible` + `membreId` si rattaché + select `club_<id>`), boutons SANS
  `name`, cases cochées associées au form des actions groupées par l'attribut HTML
  `form="clb4-selection"` (form propriétaire sous la table : plus de form englobant,
  jamais de forms imbriqués). Signatures des actions serveur INCHANGÉES. Aucune
  migration : après `git pull`, `npm run dev` suffit.
- **NAV 2 COUCHES COMPLÉTÉE (10/12)** : fin de la fusion v3.1 « BO Zoho fusionné avec la
  carte » : **l'accueil EST la carte des clubs CLB-1** (`/affaires` reprend l'écran complet
  de la carte, segments Mode/Horizon et KPIs compris ; l'ancien accueil BOA-1 « dernières
  affaires du tampon + actions rapides » est supprimé, comme dans la maquette) ;
  **bande de métriques** du flux affaires (`components/bo/AffairesMetrics.tsx`, NOUVEAU :
  au Tampon Zoho · notées due diligence /20 · prêtes à simuler · envoyées au jeu · analyse
  obsolète, compteurs de l'ancien BOA-1) insérée entre la première couche et AffairesTabs
  sur les 6 écrans du flux (style `.kpihero`, CSS neuf) ; **onglet Administrateur**
  (écran « à venir » `/administrateur`, encadré `.adm-note` de la maquette : rôles,
  paramètres du jeu, bascule simulation/actif, codes d'activation, monitoring des
  relances) ; la carte quitte l'onglet Clubs (`/clubs` redirige vers `/clubs/joueurs`,
  ClubsTabs réduit à Tampon joueurs · Animateurs · Console, liens « ← Carte des clubs »
  des fiches CLB-2/3 pointent l'accueil `/affaires`). Aucune migration : après `git pull`,
  `npm run dev` suffit.
- **C9 PRÉPARATION DÉPLOIEMENT FAITE (11/12)** : guide de déploiement production
  `docs/DEPLOIEMENT.md` (NOUVEAU) : base Neon DÉDIÉE (D5, région UE), import Vercel, tableau
  complet des variables de production (`DATABASE_URL` dédiée, `GAME_DATABASE_URL` vers la
  base Neon **du jeu** pour l'onglet Clubs D-CLB0b, trio Zoho scope
  deals+accounts+contacts, Pappers, Mistral, login administrateur), `npm run db:push` sur
  la base dédiée en partant VIERGE (le seed démo A7 est obsolète), garde « ne jamais
  pousser prisma/jeu.prisma », premier essai (carte → synchro → diligence), domaine D4 à
  terme. `docs/SECRETS.md` complété (MISTRAL_API_KEY/MISTRAL_MODEL + GAME_DATABASE_URL).
  Hygiène CI : `npm install` → **`npm ci`** (le package-lock.json est committé depuis
  `ea78cf3`), actions `checkout@v4`/`setup-node@v4` → **v5** et Node 20 → **24** (les v4
  étaient marquées « Node.js 20 deprecated »). Aucune migration : après `git pull`,
  `npm run dev` suffit. La suite de C9 (finitions de l'onglet Clubs selon la spec v3.1)
  et le déploiement réel (comptes Vercel/Neon) se font avec la spec clubs en main.
- **FLUX N°3 « ANIMATEURS » FAIT (11/12, v0.12.0, finition C9)** : le triple envoi de
  la spec v3.1 §4-ter est complet — affaires / investisseurs balisés / animateurs
  balisés. **Zoho** : `BALISE_ANIMATEURS = "Animateur Club"` (posée à la main sur la
  fiche contact du candidat, demande explicite d'Olivier), `PayloadAnimateur`
  { zohoContactId, nom, email, telephone (Phone fallback Mobile), departement, ville,
  region }, `lireAnimateursBalises()` (même pagination que le flux n°2, aucun scope
  supplémentaire : le token couvre déjà contacts.ALL). **Envoi**
  (`lib/actions.ts` `envoyerAnimateursAuJeu`) : écriture DIRECTE du tampon
  `AnimateurPotentiel` de la base du jeu via prismaJeu (D-CLB0b), idempotence par
  zohoContactId — la fiche est mise à jour SANS toucher au statut
  (DISPONIBLE/EN_POSTE/ÉCARTÉ), à la disponibilité ni aux clubs animés (R-CLB-11 :
  jamais supprimé) ; sans email = ignoré (login du futur BO animateur) ; sans dept =
  null + badge « à compléter dans Zoho » ; conflit email = écarté/compté sans arrêter
  l'envoi ; journal `AnimateurPushLog` (DERNIER payload par contact) + `AuditLog
  ENVOI_ANIMATEURS` succès comme échec. **Écrans** : Envoi (BOA-7) gagne la carte
  « Flux n°3 Animateurs » (tableau des poussés + bouton « ▶ Envoyer les animateurs au
  jeu »), ADM-1/ADM-2 notent le flux livré (balise corrigée « Animateur Club », la
  spec v3.1 prime sur l'anticipation C7 « Animateur SylvaGreen »).
  ⚠ Après `git pull` : `npm run db:push` requis (table `AnimateurPushLog` + valeur
  d'énum `AuditAction.ENVOI_ANIMATEURS` — base du BO uniquement, RIEN côté jeu),
  puis `npm run dev`. Reste de C9 : le déploiement réel Vercel + Neon dédiée AVEC
  Olivier (guide `docs/DEPLOIEMENT.md`).
- **FINITIONS ENVOI + NAV FAITES (11/12, v0.12.1, retour d'Olivier)** : le cadre noir
  de débogage (dump JSON du payload « exemple » sous le tableau du flux n°1) est
  RETIRÉ de l'écran Envoi — un reste de mise au point qui n'avait pas sa place en
  production ; dans `BoHeader`, le libellé de session ne s'affiche plus quand il
  vaut le fallback « Administrateur » (doublon avec l'onglet Administrateur,
  signalé par Olivier). Aucune migration, aucun geste : `git pull` + `npm run dev`.
- **C10.1 PRÉNOM DES ANIMATEURS FAIT (12/12, v0.14.0, retour d'Olivier « si tu mets le prénom pour les joueurs, il faut le mettre pour les animateurs »)** : `AnimateurPotentiel.prenom` (nullable, même discipline que `JoueurPotentiel` — deux animateurs peuvent porter le même nom de famille). **Flux n°3** : `PayloadAnimateur` gagne `prenom` (Zoho `First_Name`, déjà lu par `CHAMPS_CONTACTS`), l'écriture idempotente `envoyerAnimateursAuJeu` l'emporte à la création COMME à la mise à jour (relancer l'envoi aligne les fiches existantes). **Écrans** : Administrateur onglet Animateurs et ADM-1 (liste + select d'affectation + fiche ADM-2) trient par nom puis prénom et affichent « NOM Prénom ». `prisma/jeu.prisma` suit le schéma du jeu (v3.10.1). ⚠ Après `git pull` : `npm install` (double `prisma generate` — le champ prenom du client jeu), PAS de `db:push` BO (la table vit côté jeu : côté JEU `git pull` + `npm run db:push` D'ABORD, puis relancer l'envoi du flux n°3 pour remplir les prénoms).
- **C10.2 COOKIE DE SESSION DÉDIÉ FAIT (12/12, v0.14.1, incident de recette)** : BO et jeu tournent ENSEMBLE sur localhost en dev (ports différents, mais les cookies ignorent les ports) — les deux Auth.js partageaient le nom par défaut « authjs.session-token », se connecter au jeu écrasait la session du BO (« Session expirée : reconnectez-vous. » au premier clic sur Générer de l'écran Administrateur). Le BO pose son cookie sous « sgz.session-token » (le jeu fait pareil de son côté en v3.10.2). Aucune migration ; après `git pull` : se reconnecter (le cookie change de nom).
- **C10 FINITIONS ADMINISTRATEUR FAITES (12/12, v0.13.1, retour d'Olivier)** : l'écran
  Administrateur passe en **ONGLETS** pour tenir le régime nominal (20 clubs, 30
  animateurs, 150 joueurs) — Clubs (codes d'activation + traçabilité), Animateurs,
  Joueurs, Membres bloqués, Compte jeu — chaque onglet est un lien GET `?tab=` qui ne
  charge QUE ses listes (une fonction async par onglet, types inférés). Lignes en
  **GRILLE nom · info élargie · état · action** : le nom de famille d'abord (base du
  tri, prénom juste après), l'info secondaire agrandie dans sa colonne, l'état
  (ESPACE CRÉÉ/ATTENDU, code, statut) AVANT le bouton. Le bouton de relance devient
  un composant client à états (`RelanceForm`, useActionState) : **VERT au repos →
  ORANGE pendant la relance → VERT consignée**, message à droite du bouton ;
  l'action `consignerRelance` vérifie chaque étape et remonte l'erreur adéquate :
  session expirée, email invalide, joueur absent du tampon (resynchroniser le flux
  n°2), espace déjà créé (relance inutile), contenu d'email mal généré, échec
  d'écriture au journal — le contenu (objet + corps) est généré et JOURNALISÉ dans
  l'AuditLog, la brique T1 branchera l'envoi réel dessus. Aucune migration :
  `git pull` + `npm run dev`.
- **C10b ÉCRAN ADMINISTRATEUR RÉEL FAIT (11/12, v0.13.0)** : la page « à venir »
  `app/administrateur` devient la console de pilotage du jeu (spec v3.1 §12) —
  **génération/régénération des codes d'activation des clubs** (R-CLB-12 :
  6 caractères sans ambigus, uniques, écrits dans `Club.activationCode` de la
  base du jeu via prismaJeu ; le joueur les saisit sur sa vitrine, l'animateur
  ne fait que les lire), **codes animateurs personnels**
  (`AnimateurPotentiel.codeAnimateur`, le login « Mon club » du jeu livré en
  C10a, à donner à la main avec l'email), **traçabilité des activations**
  (`ClubActivationUsage`, 50 dernières : code, club, email, résultat
  MEMBRE/INVITÉ/REFUSÉ, motif), **espaces joueurs** (rapprochement email
  tampon ↔ comptes `User` du jeu : ESPACE CRÉÉ / ESPACE ATTENDU) avec bouton
  « Consigner une relance » (JOURNAL uniquement dans `AuditLog
  RELANCE_ESPACE` — l'envoi réel arrive avec la brique T1), **réactivation des
  membres bloqués** (R-CLB-14 : SEUL l'administrateur réactive, le motif reste
  tracé dans la ligne), **bascule minimale simulation/actif** (table `GameConfig`
  clé « mode », déclarative — les mécanismes réels arrivent avec la brique T)
  et comptage des comptes du jeu par rôle. `prisma/jeu.prisma` reçoit les
  modèles C10a (règle : copie du schéma du jeu). ⚠ Après `git pull` :
  `npm install` (double `prisma generate` — clients BO + jeu régénérés), puis
  `npm run db:push` (base du BO uniquement : enum `AuditAction.RELANCE_ESPACE`
  + table `GameConfig` ; les tables clubs vivent côté jeu, migrées par la
  brique C10a du jeu), puis `npm run dev`.
- **A6 FAITE** : critères modulables + durcissement — écran Critères & administration réel :
  formulaire des 8 poids (PoidsForm, composant client : total en DIRECT, bouton bloqué tant
  que le total ne fait pas 20, chaque poids entier 0..6), action serveur enregistrerPoids
  (validation stricte serveur + upsert CriteriaConfig + AuditLog CRITERES). Arbitrages
  Olivier 08/12 : total FIGÉ à 20 (note /20 contractuelle du jeu), PAS de recalcul
  automatique des notes existantes (chaque analyse garde son snapshot criteriaSet, le
  bouton Recalculer est supprimé). Journal d'audit RÉEL (50 dernières actions AuditLog :
  horodatage, action, acteur, détail du meta). Archivage motivé dans la fiche affaire
  BOA-3 (pop-up du tampon) : « Archiver (motif requis) » ouvre un formulaire à motif
  OBLIGATOIRE, action archiverAffaire (status ARCHIVEE + archivedAt + archiveReason +
  AuditLog ARCHIVAGE ; une ENVOYEE n'est JAMAIS archivable, l'affaire disparaît des
  listes sans être supprimée) ; « Sélectionner pour simulation » de la fiche est aussi
  branché (même action et mêmes garde-fous que l'écran notées).
  ⚠ Après `git pull` : `npm run db:push` requis (nouvelle valeur d'énum AuditAction : CRITERES).
- A7 : OBSOLÈTE — le dataset démo (Lesbats, BGI, Gonnachon) a été remplacé par les données
  réelles : LES-001 et BGI-001 sont des affaires Zoho réelles, Gonnachon supprimée du seed.
- **MOTEUR SPV — LOT 1 « CONTRAT LOYERS » FAIT (21/12, v0.16.0, brique « vérification des
  calculs »)** : le jeu étant un modèle equity (loyers bruts versés au joueur, aucune
  banque), le passage au modèle métier réel V3 exige que le CONTRAT BO→jeu transporte les
  LOYERS du montage. La synchro lit 3 champs de plus du layout Deals Refinancement
  (`Loyer_mensuel_propos`, `Taux_nominal_accord`, `Valeur_r_siduelle`) : loyer client
  factuel + VR ; le LOYER BANCAIRE est CALCULÉ à la synchro par annuité (taux nominal
  proportionnel r/12, VR payée en sus) sur le prêt = montant financé − apport SPV
  (repli prix HT si le financé manque) — colonnes Affaire `loyerClientCents` /
  `loyerBanqueCents` / `vrCents` / `clubMarginPct` (part de la marge revenant au club,
  override par affaire, NON lue au CRM : null = 50 au transport, partage 50/50 Lesbats).
  Deux CORRECTIFS de recensement (captures psql du 21/12) : (1) le re-basing
  `targetAmountCents = apport` s'applique UNIQUEMENT aux CRÉDIT-BAIL — capital et prêt
  participatif souscrivent la LEVÉE / le PRÊT entier (D6 : CB seul ; les copies Corrèze
  BGI/MAL/GAU étaient souscrites sur l'« apport ») ; (2) `Dur_e_des_loyers` saisie en
  ANNÉES (« 6 ans ») est CONVERTIE en mois (le stock du jeu portait des durées 6 et 8,
  des années prises pour des mois). Le payload gagne `loyerClientCents`,
  `loyerBanqueCents`, `vrCents`, `clubMarginPct` ; `recalerMontageSpv` écrit en plus les
  4 clés sur les ReadyDeal du jeu (base corrigée par type au passage) ;
  `prisma/jeu.prisma` suit (4 colonnes ReadyDeal + Deal, en avance sur la brique jeu
  v3.16.0). ⚠ Après `git pull` : `npm install` (double `prisma generate` — les colonnes
  du client jeu) + `npm run db:push` (4 colonnes additives Affaire, base BO) puis
  `npm run dev`. Le RECALAGE ne réussira qu'après la migration du JEU (jeu v3.16.0 :
  `git pull` + `npm run db:push` côté jeu D'ABORD, sinon message explicite « base du
  jeu à migrer »). Ensuite : Synchroniser le tampon (charge les loyers du CRM), Envoyer
  au jeu les nouvelles affaires, Recaler les affaires déjà poussées (base = apport au
  centime pour les CB, base = levée pour capital/PP, + loyers), puis re-simuler dans un
  club (retirer les anciennes copies au préalable ou réinitialiser la session).
- **RECETTE « PART CLUB » ET TYPAGE FAITE (21/12, v0.17.0)** : la recette du
  stock réel (9 affaires re-poussées) a révélé que le libellé CRM
  « Location/Cession » / « Prise de capital » n'était jamais traduit vers
  l'énumération du jeu : `produitVersType()` (normalisation sans accents,
  ordre participatif > capital > location/cession, libellé inconnu → null)
  équipe le payload ET le recalage ; le recalage pose désormais
  `productType` et `durationMonths` (12-360) sur les ReadyDeal du jeu. La
  part de la marge SPV revenant au club est éditable PAR AFFAIRE dans la
  fiche du tampon (`enregistrerPartClub`, audit `PART_CLUB`, null = défaut
  50), transportée par le poussage et le recalage ; le recalage RÉGÉNÈRE
  l'échéancier V3 des copies déjà simulées en club (`lib/spvSchedule.ts`,
  réplique conforme du moteur du jeu à maintenir en sync ; la base de
  souscription des copies n'est jamais touchée, meta `copiesRecalees`),
  effet au prochain jalon validé. ⚠ Migration additive : `PART_CLUB` dans
  l'enum `AuditAction` — `npm run db:push` côté BO (déjà appliqué en
  recette le 21/12) puis `npm run dev`.
- **HORIZON FIGÉ 2026 → 2036 FAIT (23/12, v0.19.0, arbitrage d'Olivier)** : le
  segment Horizon de la carte CLB-1 (« Aujourd'hui fin 2026 | Fin 2027 »,
  2 positions) devient une liste FIGÉE d'années 2026 → 2036 (11 boutons,
  `lib/horizons.ts` : `HORIZONS`, `HORIZON_MIN/MAX`, `borneHorizon`). Chaque
  année montre tous les clubs dont l'année visée est ≤ l'année choisie (les
  ARCHIVÉS restent masqués), la valeur par défaut est l'année en cours : la
  carte conserve ainsi l'historique de la progression des clubs d'année en
  année, argument marketing d'une gestion du fonds propre. Les formulaires
  création (dept) et édition (fiche club) énumèrent la même liste via
  `HORIZONS.map` (défauts 2027 inchangés), les gardes serveur
  `creerClub`/`modifierClub` passent de 2026-2035 à
  `HORIZON_MIN`-`HORIZON_MAX` avec message « entre 2026 et 2036 », et le
  segment à 11 boutons est resserré (`.clb-seg-annees`, globals.css). KPI
  « clubs prospects » et panneau latéral affichent l'année choisie. AUCUNE
  migration Prisma, aucune dépendance, aucun changement de schéma
  (`horizonAnnee` déjà Int côté jeu) : `git pull` puis `npm run dev`.
- **CORRECTIF CARTE « CLUBS À LA MER » FAIT (23/12, v0.19.1)** : diagnostic
  géométrique (point-dans-polygone sur les 96 tracés SVG) : 24 ancres
  `mx/my` de `lib/departements.ts` tombaient HORS de leur département —
  dont 9 dans la mer (Gironde, Manche, Morbihan, Charente-Maritime, Var,
  Alpes-Maritimes, Pyrénées-Orientales, Doubs, Bas-Rhin) : les pastilles
  clubs des départements côtiers s'affichaient dans l'océan, et le tracé
  de Paris flottait à 230 px de son emplacement (près de la frontière
  luxembourgeoise, ancre orpheline). Correctif : 63 ancres recalculées
  en « pôle d'inaccessibilité » (point le plus profond du polygone,
  marge ≥ 8 px du bord pour absorber les décalages des marqueurs), Paris
  réimplanté dans son trou réel entre 92/93/94/77/78 (tracé 49×26 px
  remplacé par un tracé à l'échelle ~7×5 px) avec ancre dans le blob.
  Vérification : 96/96 ancres dans leur département, 0 marqueur en mer
  (1 club, 2 affaires, 3 joueurs testés), pastilles des micro-dépts
  (75, 90, 92-94) dépassent inévitablement sur le voisin (taille <
  décalage marqueur, design initial). AUCUNE migration, aucune
  dépendance : `git pull` + `npm run dev`. Reste connu (design initial,
  non corrigé) : l'empilement du 2e/3e club (11 px verticaux) peut
  déborder du polygone sur les départements étroits (Calvados,
  Finistère, Ardennes…).
