"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode, porteeEntre, regionDe } from "@/lib/departements";
import { buildStandardSchedule, standardPartCents } from "@/lib/engine/schedule";
import { HORIZON_MAX, HORIZON_MIN } from "@/lib/horizons";

// Brique C3 (chantier « Clubs investisseurs », spec v3.1 §7/§8) —
// actions d'affectation d'affaires et de pilotage des clubs, dans le
// back-office ADMINISTRATEUR (D-CLB0b) : écritures dans la base du jeu
// via le second client Prisma (prismaJeu). Le BO du jeu ne porte
// AUCUNE de ces routes.
//
// Règles transportées ici (R-CLB-1 à R-CLB-5) :
//   - R-CLB-1 : la portée se DÉDUIT de la géographie (LOCALE = même
//     dept, VOISINAGE = limitrophes, NATIONALE = le reste) — elle ne
//     se saisit jamais à la main ;
//   - R-CLB-2 : en mode SIMULATION, affectation libre (badge « hors
//     territoire » indicatif) ;
//   - R-CLB-3 : en mode ACTIF, NATIONALE confirmée explicitement —
//     la bascule de mode est un changement de JeuMode (spec §10) ;
//     aujourd'hui les affectations naissent en SIMULATION ;
//   - R-CLB-4 : idempotence (@@unique clubId+affaireId+mode, upsert)
//     et retrait réversible tant qu'aucune session n'a consommé
//     l'affaire — depuis C4, la session copie l'affaire affectée
//     dans son catalogue et le retrait devient refusé (garde dans
//     retirerAffectation, historique des parties intangible) ;
//   - R-CLB-5 : une affaire sans département reste affectable en
//     simulation (portée NATIONALE) ; le blocage en actif arrivera
//     avec la bascule de mode.
//   - R-CLB-9 (C7, §8bis) : une affaire FÉDÉRÉE est une NATIONALE
//     confirmée, proposée dans plusieurs clubs SIMULTANÉMENT —
//     toutes les souscriptions remonteront dans la base unique
//     (model Souscription) et le taux de remplissage GLOBAL de
//     l'affaire pilotera la clôture en mode actif.

async function administrateur(): Promise<string> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  return session.user?.name ?? "Administrateur";
}

// §7 étape 3 : créer un club depuis la fiche département. Le club
// naît PROSPECT ; il passe ANIME à sa première session, ARCHIVE s'il
// s'éteint. L'animateur du club sera choisi dans la liste des
// animateurs potentiels (R-CLB-11, brique C7).
export async function creerClub(formData: FormData): Promise<void> {
  await administrateur();
  const codeDept = String(formData.get("codeDept") ?? "").trim();
  const nom = String(formData.get("nom") ?? "").trim();
  const ville = String(formData.get("ville") ?? "").trim();
  const horizon = Number(formData.get("horizonAnnee") ?? 2027);

  if (!departementParCode(codeDept)) {
    throw new Error("Département inconnu : " + codeDept);
  }
  if (nom.length < 3) {
    throw new Error("Le nom du club doit faire au moins 3 caractères.");
  }
  if (!Number.isInteger(horizon) || horizon < HORIZON_MIN || horizon > HORIZON_MAX) {
    throw new Error("Horizon invalide (année visée entre 2026 et 2036).");
  }

  const jeu = prismaJeu();
  await jeu.club.create({
    data: {
      nom,
      codeDept,
      ville: ville.length > 0 ? ville : null,
      statut: "PROSPECT",
      horizonAnnee: horizon,
    },
  });

  revalidatePath("/clubs");
  revalidatePath(`/clubs/dept/${codeDept}`);
}

// §7 étape 4 / CLB-2 / CLB-3 : affecter une affaire du stock à un
// club. Portée calculée (R-CLB-1), idempotent (R-CLB-4), fédérée
// optionnelle (R-CLB-9, C7 : une NATIONALE confirmée seulement).
export async function affecterAffaire(formData: FormData): Promise<void> {
  const qui = await administrateur();
  const clubId = String(formData.get("clubId") ?? "");
  const affaireId = String(formData.get("affaireId") ?? "");
  // Case « fédérée » du pool de la console (C7, R-CLB-9) :
  // absente = affaire simplement partagée, non fédérée.
  const federee = formData.get("federee") !== null;

  const jeu = prismaJeu();
  const club = await jeu.club.findUnique({ where: { id: clubId } });
  const affaire = await jeu.readyDeal.findUnique({ where: { id: affaireId } });
  if (!club) throw new Error("Club introuvable.");
  if (!affaire) throw new Error("Affaire introuvable.");
  if (club.statut === "ARCHIVE") {
    throw new Error("Ce club est archivé : il ne reçoit plus d'affectation.");
  }

  const portee = porteeEntre(club.codeDept, affaire.departement);

  // Garde R-CLB-9 (C7) : une affaire fédérée est une NATIONALE
  // confirmée. La case cochée sur une LOCALE/VOISINAGE est refusée —
  // l'affaire redevient fédérable si son département est réparé côté
  // stock et que la portée recalculée repasse NATIONALE.
  if (federee && portee !== "NATIONALE") {
    throw new Error(
      "Une affaire fédérée est une NATIONALE confirmée (R-CLB-9) : cette affaire est " +
        portee +
        " pour ce club. Décochez « fédérée », ou complétez le département de l'affaire côté stock.",
    );
  }

  await jeu.clubAffaire.upsert({
    where: {
      clubId_affaireId_mode: { clubId, affaireId, mode: "SIMULATION" },
    },
    create: {
      clubId,
      affaireId,
      portee,
      mode: "SIMULATION",
      federee,
      affectePar: qui,
    },
    // Ré-affecter une affaire déjà affectée : sans doublon (R-CLB-4),
    // la portée est simplement recalculée (le dept a pu être réparé
    // côté Zoho entre-temps) et le drapeau fédéré suit la case.
    update: { portee, federee, affectePar: qui, affecteAt: new Date() },
  });

  revalidatePath("/clubs");
  revalidatePath(`/clubs/club/${clubId}`);
  revalidatePath(`/clubs/dept/${club.codeDept}`);
}

// R-CLB-4 : retrait d'une affectation, réversible tant qu'aucune
// session n'a consommé l'affaire. Depuis C4, la création de session
// copie chaque affaire PRÊTE affectée dans le catalogue de la
// session : une affaire consommée ne se retire plus (l'historique
// des parties est intangible, spec §5 — l'affectation, elle, peut
// disparaître quand la session a copié depuis le stock, jamais
// l'inverse). Fix 22/12 (retour Olivier : overlay Runtime Error en
// dev au retrait d'une affaire consommée) : la garde reste, mais le
// refus se rend en bandeau ?erreur=consommee (pattern du fix 15/12
// de creerSession) au lieu d'un throw brut.
export async function retirerAffectation(formData: FormData): Promise<void> {
  await administrateur();
  const affectationId = String(formData.get("affectationId") ?? "");

  const jeu = prismaJeu();
  const affectation = await jeu.clubAffaire.findUnique({
    where: { id: affectationId },
    include: { club: true },
  });
  if (!affectation) return; // déjà retirée : retrait idempotent

  // Garde de consommation (brique C4) : l'affaire a-t-elle été copiée
  // dans le catalogue d'une session DE CE club ?
  const sessions = await jeu.clubSession.findMany({
    where: { clubId: affectation.clubId },
    select: { id: true },
  });
  const consommee = await jeu.deal.findFirst({
    where: {
      readyDealId: affectation.affaireId,
      sessionId: { in: sessions.map((s) => s.id) },
    },
    select: { id: true },
  });
  if (consommee) {
    // « retour » vient d'un champ caché du formulaire appelant
    // (console, fiche club, fiche département) ; la fiche club sert
    // de repli. Le retrait reste refusé : l'historique des parties
    // est intangible, seul l'affichage change (bandeau, pas crash).
    const retour = String(formData.get("retour") ?? "").trim();
    const base =
      retour.startsWith("/clubs") && !retour.includes("//")
        ? retour
        : `/clubs/club/${affectation.clubId}`;
    redirect(`${base}${base.includes("?") ? "&" : "?"}erreur=consommee`);
  }

  await jeu.clubAffaire.delete({ where: { id: affectationId } });

  revalidatePath("/clubs");
  revalidatePath(`/clubs/club/${affectation.clubId}`);
  revalidatePath(`/clubs/dept/${affectation.club.codeDept}`);
}

// CLB-2 volet Clubs / CLB-3 : éditer un club (ville, année visée,
// statut PROSPECT → ANIME → ARCHIVE). Le changement d'animateur avec
// conservation d'historique arrive avec la liste des animateurs
// potentiels (R-CLB-11, brique C7).
export async function modifierClub(formData: FormData): Promise<void> {
  await administrateur();
  const clubId = String(formData.get("clubId") ?? "");
  const ville = String(formData.get("ville") ?? "").trim();
  const horizon = Number(formData.get("horizonAnnee") ?? 0);
  const statut = String(formData.get("statut") ?? "");
  const codeDept = String(formData.get("codeDept") ?? "").trim();

  if (!["PROSPECT", "ANIME", "ARCHIVE"].includes(statut)) {
    throw new Error("Statut de club invalide.");
  }
  if (!Number.isInteger(horizon) || horizon < HORIZON_MIN || horizon > HORIZON_MAX) {
    throw new Error("Horizon invalide (année visée entre 2026 et 2036).");
  }

  const jeu = prismaJeu();
  await jeu.club.update({
    where: { id: clubId },
    data: {
      ville: ville.length > 0 ? ville : null,
      horizonAnnee: horizon,
      statut: statut as "PROSPECT" | "ANIME" | "ARCHIVE",
    },
  });

  revalidatePath("/clubs");
  revalidatePath(`/clubs/club/${clubId}`);
  if (codeDept.length > 0) revalidatePath(`/clubs/dept/${codeDept}`);
}

// Script d'événements d'une affaire du stock (eventScript Json) —
// copie conforme de eventScriptItemSchema (lib/readyDeals.ts du
// jeu) : les items non conformes sont ignorés au moment de la copie
// (best-effort, au plus 5 événements par affaire), jamais révélés
// avant leur mois d'ancrage (isRevealed reste false par défaut).
const eventScriptItemSchema = z.object({
  anchorMonth: z.coerce.number().int().min(0).max(360),
  type: z.enum(["RETARD", "DEFAUT", "SINISTRE", "SUCCES", "SORTIE"]),
  label: z.string().trim().min(3).max(200),
  transformation: z.enum(["DELAY", "SUSPEND", "REDUCE", "INCREASE", "CLOSE"]),
  transformationParam: z.coerce.number().int().min(0).max(120).nullable(),
});

// Brique C4 (spec v3.1 §5/§7 étape 6 — « branchement chantier 2 ») :
// créer une session pour un club depuis le BO. Le catalogue est
// PRÉ-REMPLI depuis les affaires affectées au club : chaque affaire
// PRÊTE (statut READY + type, montant, durée et note /20 saisis
// côté stock) est copiée dans la session — copie conforme de
// simulateReadyDealAction du jeu, l'affectation n'est jamais
// destructive (§5 : la session copie, le stock et l'affectation
// restent). L'échéancier standard est recalculé par lib/engine
// (copie conforme du module pur du jeu), le script d'événements
// est recopié tel quel. La session naît avec ses 5 jalons T0-T4
// (pattern seed du jeu : sans jalons, le FO la croirait terminée).
// Le code d'invitation à 6 chiffres est affiché sur la fiche club ;
// son envoi aux membres arrive avec la brique C10. §7-3 : un club
// PROSPECT passe ANIME à sa première session.
export async function creerSession(formData: FormData): Promise<void> {
  await administrateur();
  const clubId = String(formData.get("clubId") ?? "");
  const nom = String(formData.get("nom") ?? "").trim();
  // Fix 15/12 (retour Olivier, crash « Aucune affaire PRÊTE » sur le
  // Club Corrèze) : une action serveur appelée depuis un <form> ne
  // doit JAMAIS throw pour une erreur utilisateur — en dev ça fait
  // l'overlay Runtime Error. Redirection avec ?erreur=<code>, la
  // fiche club affiche le bandeau correspondant
  // (ERREURS_SESSION_BO) avec la marche à suivre.
  if (nom.length < 3) {
    redirect(`/clubs/club/${clubId}?erreur=nom-court`);
  }

  const jeu = prismaJeu();
  const club = await jeu.club.findUnique({ where: { id: clubId } });
  if (!club) {
    redirect(`/clubs/club/${clubId}?erreur=club-introuvable`);
  }
  if (club.statut === "ARCHIVE") {
    redirect(`/clubs/club/${clubId}?erreur=club-archive`);
  }

  // Catalogue pré-rempli : affaires affectées au club dont la
  // ReadyDeal est PRÊTE (même garde que « Simuler dans ce club »
  // côté jeu — les affaires à compléter ne sont pas copiables).
  const affectations = await jeu.clubAffaire.findMany({
    where: { clubId, mode: "SIMULATION" },
    include: { affaire: true },
  });
  const pretes = affectations
    .map((x) => x.affaire)
    .filter(
      (a) =>
        a.status === "READY" &&
        a.productType !== null &&
        a.targetAmountCents !== null &&
        a.durationMonths !== null &&
        a.credibilityNote !== null,
    );
  if (pretes.length === 0) {
    // Fix 15/12 : plus de crash — le bandeau de la fiche explique
    // qu'il faut d'abord calibrer les affaires affectées (type,
    // montant, durée, note /20) côté stock du jeu, puis les voir
    // passer au statut PRÊTE avant de créer la session.
    redirect(`/clubs/club/${clubId}?erreur=aucune-affaire-prete`);
  }

  // Code d'invitation : 6 chiffres, unique entre toutes les sessions
  // du jeu (le FO l'affiche aux joueurs, il doit être stable).
  let invitationCode = "";
  for (let essai = 0; essai < 20; essai++) {
    const candidat = String(Math.floor(100000 + Math.random() * 900000));
    const pris = await jeu.clubSession.findUnique({
      where: { invitationCode: candidat },
      select: { id: true },
    });
    if (!pris) {
      invitationCode = candidat;
      break;
    }
  }
  if (invitationCode === "") {
    redirect(`/clubs/club/${clubId}?erreur=code-invitation`);
  }

  const regionSession = regionDe(club.codeDept);

  await jeu.$transaction(async (tx) => {
    const nouvelle = await tx.clubSession.create({
      data: {
        name: nom,
        invitationCode,
        isOpen: true,
        region: regionSession,
        clubId,
      },
    });

    // Jalons T0 à T4 (pattern seed du jeu) : la session neuve démarre
    // à T0, le FO prend le premier jalon ouvert.
    await tx.sessionStep.createMany({
      data: [0, 1, 2, 3, 4].map((step) => ({
        sessionId: nouvelle.id,
        step,
      })),
    });

    // Copie du catalogue (best-effort par affaire : un calibrage
    // invalide est sauté, mais une session sans AUCUNE affaire
    // copiable annule tout — la transaction rollback).
    let copiees = 0;
    for (const affaire of pretes) {
      const {
        productType,
        targetAmountCents,
        durationMonths,
        credibilityNote,
      } = affaire;
      if (
        productType === null ||
        targetAmountCents === null ||
        durationMonths === null ||
        credibilityNote === null
      ) {
        continue; // re-garde inutile en pratique, mais type-safe
      }

      const schedule = buildStandardSchedule({
        type: productType,
        targetAmountCents,
        expectedTriPercent: affaire.targetIrr ?? 0,
        durationMonths,
      });
      if (schedule.length === 0) continue; // calibrage invalide : skip

      // Profil de risque : A/B/C saisi côté stock, sinon B (même
      // convention que le jeu).
      const profil: "A" | "B" | "C" =
        affaire.riskLevel === "A"
          ? "A"
          : affaire.riskLevel === "C"
            ? "C"
            : "B";

      const deal = await tx.deal.create({
        data: {
          sessionId: nouvelle.id,
          name: affaire.name,
          beneficiary: affaire.beneficiary ?? "",
          activityDescription: affaire.descriptionActivity ?? "",
          assetDescription: affaire.descriptionEquipment ?? "",
          type: productType,
          isCoupDeCoeur: affaire.favourite,
          credibilityNote,
          riskProfile: profil,
          targetAmountCents,
          partPerSubscriberCents: standardPartCents(targetAmountCents),
          expectedTriPercent: affaire.targetIrr ?? 0,
          durationMonths,
          appearAtStep: affaire.appearAtStep,
          // Session neuve : jalon courant = T0 — l'affaire naît OPEN
          // si elle apparaît dès T0, PROGRAMMED sinon (le FO la
          // révélera au bon jalon).
          status: affaire.appearAtStep <= 0 ? "OPEN" : "PROGRAMMED",
          readyDealId: affaire.id,
          region: affaire.region,
        },
      });

      await tx.scheduleEntry.createMany({
        data: schedule.map((e) => ({
          dealId: deal.id,
          monthIndex: e.monthIndex,
          phase: e.phase,
          label: e.label ?? null,
          amountCents: e.amountCents,
        })),
      });

      // Script d'événements : items invalides ignorés (best-effort),
      // jamais révélés avant leur mois d'ancrage.
      const scriptBrut = affaire.eventScript as unknown;
      const items: unknown[] = Array.isArray(scriptBrut) ? scriptBrut : [];
      const valides: z.infer<typeof eventScriptItemSchema>[] = [];
      for (const item of items) {
        const parse = eventScriptItemSchema.safeParse(item);
        if (parse.success) valides.push(parse.data);
      }
      if (valides.length > 0) {
        await tx.gameEvent.createMany({
          data: valides.map((e) => ({
            dealId: deal.id,
            anchorMonth: e.anchorMonth,
            type: e.type,
            label: e.label,
            transformation: e.transformation,
            transformationParam: e.transformationParam,
          })),
        });
      }

      copiees++;
    }

    if (copiees === 0) {
      // redirect() lève NEXT_REDIRECT : la transaction Prisma est
      // annulée (rollback), aucune session partielle ne reste.
      redirect(`/clubs/club/${clubId}?erreur=calibrage-invalide`);
    }

    // §7-3 : le club passe ANIME à sa première session.
    if (club.statut === "PROSPECT") {
      await tx.club.update({
        where: { id: clubId },
        data: { statut: "ANIME" },
      });
    }
  });

  revalidatePath("/clubs");
  revalidatePath(`/clubs/club/${clubId}`);
  revalidatePath(`/clubs/dept/${club.codeDept}`);
  revalidatePath("/clubs/console");
}
