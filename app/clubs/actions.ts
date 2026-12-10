"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode, porteeEntre } from "@/lib/departements";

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
//     et retrait réversible tant qu'aucune session n'a consommé —
//     aucune consommation n'existe encore (le catalogue pré-rempli
//     de session arrive en C4, qui ajoutera le garde) ;
//   - R-CLB-5 : une affaire sans département reste affectable en
//     simulation (portée NATIONALE) ; le blocage en actif arrivera
//     avec la bascule de mode.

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
  if (!Number.isInteger(horizon) || horizon < 2026 || horizon > 2035) {
    throw new Error("Horizon invalide (année visée entre 2026 et 2035).");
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
// club. Portée calculée (R-CLB-1), idempotent (R-CLB-4).
export async function affecterAffaire(formData: FormData): Promise<void> {
  const qui = await administrateur();
  const clubId = String(formData.get("clubId") ?? "");
  const affaireId = String(formData.get("affaireId") ?? "");

  const jeu = prismaJeu();
  const club = await jeu.club.findUnique({ where: { id: clubId } });
  const affaire = await jeu.readyDeal.findUnique({ where: { id: affaireId } });
  if (!club) throw new Error("Club introuvable.");
  if (!affaire) throw new Error("Affaire introuvable.");
  if (club.statut === "ARCHIVE") {
    throw new Error("Ce club est archivé : il ne reçoit plus d'affectation.");
  }

  const portee = porteeEntre(club.codeDept, affaire.departement);

  await jeu.clubAffaire.upsert({
    where: {
      clubId_affaireId_mode: { clubId, affaireId, mode: "SIMULATION" },
    },
    create: {
      clubId,
      affaireId,
      portee,
      mode: "SIMULATION",
      affectePar: qui,
    },
    // Ré-affecter une affaire déjà affectée : sans doublon (R-CLB-4),
    // la portée est simplement recalculée (le dept a pu être réparé
    // côté Zoho entre-temps).
    update: { portee, affectePar: qui, affecteAt: new Date() },
  });

  revalidatePath("/clubs");
  revalidatePath(`/clubs/club/${clubId}`);
  revalidatePath(`/clubs/dept/${club.codeDept}`);
}

// R-CLB-4 : retrait d'une affectation, réversible tant qu'aucune
// session n'a consommé l'affaire (aucune consommation à ce jour).
export async function retirerAffectation(formData: FormData): Promise<void> {
  await administrateur();
  const affectationId = String(formData.get("affectationId") ?? "");

  const jeu = prismaJeu();
  const affectation = await jeu.clubAffaire.findUnique({
    where: { id: affectationId },
    include: { club: true },
  });
  if (!affectation) return; // déjà retirée : retrait idempotent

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
  if (!Number.isInteger(horizon) || horizon < 2026 || horizon > 2035) {
    throw new Error("Horizon invalide (année visée entre 2026 et 2035).");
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
