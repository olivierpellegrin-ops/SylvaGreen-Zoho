"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode } from "@/lib/departements";

// Brique C7 (chantier « Clubs investisseurs », spec v3.1 §8bis) —
// pilotage du tampon des ANIMATEURS POTENTIELS dans le back-office
// ADMINISTRATEUR (D-CLB0b, écrans ADM-1/ADM-2) : écritures dans la
// base du jeu via le second client Prisma (prismaJeu), sur les tables
// posées en C7 côté jeu.
//
// Règles transportées ici (R-CLB-11, D-CLB3) :
//   - UN SEUL animateur par club (la colonne club.animateurId change
//     de valeur), un animateur peut porter PLUSIEURS clubs ;
//   - le remplacement conserve l'historique : rien n'est détruit, les
//     sessions et les affectations passées ne bougent jamais ;
//   - un animateur est JAMAIS supprimé : « Écarter » pose ECARTE (la
//     fiche reste pour la traçabilité), « Restaurer » ramène
//     DISPONIBLE ;
//   - statut automatique : DISPONIBLE (aucun club animé) ↔ EN_POSTE
//     (anime au moins un club), recalculé à chaque affectation et
//     retrait ;
//   - l'email est le login du futur BO animateur (brique C10) : il
//     est unique dès la saisie manuelle ; le flux Zoho n°3 (balise
//     « Animateur SylvaGreen », idempotence zohoContactId) alimente
//     demain ce tampon.

async function administrateur(): Promise<string> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  return session.user?.name ?? "Administrateur";
}

function revaluerAnimateur(
  animateurId: string,
  clubId: string | null,
  clubDept: string | null,
) {
  revalidatePath("/clubs");
  revalidatePath("/clubs/animateurs");
  revalidatePath(`/clubs/animateurs/${animateurId}`);
  revalidatePath("/clubs/console");
  if (clubDept) revalidatePath(`/clubs/dept/${clubDept}`);
  if (clubId) revalidatePath(`/clubs/club/${clubId}`);
}

// Passe l'animateur EN_POSTE s'il anime au moins un club, DISPONIBLE
// sinon (R-CLB-11 : recalcul du statut, jamais de suppression). Un
// animateur ECARTE ne change pas : cet état ne se lève que par
// « Restaurer ».
async function recalerStatut(
  jeu: ReturnType<typeof prismaJeu>,
  animateurId: string,
) {
  const animateur = await jeu.animateurPotentiel.findUnique({
    where: { id: animateurId },
  });
  if (!animateur || animateur.statut === "ECARTE") return;
  const animes = await jeu.club.count({ where: { animateurId } });
  await jeu.animateurPotentiel.update({
    where: { id: animateurId },
    data: { statut: animes > 0 ? "EN_POSTE" : "DISPONIBLE" },
  });
}

// ADM-1 : saisie manuelle d'un candidat à l'animation (§8bis). Le flux
// Zoho n°3 alimentera demain ce tampon (idempotence zohoContactId) ;
// la saisie manuelle reste le canal principal aujourd'hui.
export async function creerAnimateur(formData: FormData): Promise<void> {
  await administrateur();
  const nom = String(formData.get("nom") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const codeDept = String(formData.get("codeDept") ?? "").trim();
  const disponibilite = String(formData.get("disponibilite") ?? "").trim();

  if (nom.length < 3) {
    throw new Error("Le nom de l'animateur doit faire au moins 3 caractères.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Email invalide (c'est le login du futur BO animateur, C10).");
  }
  if (codeDept.length > 0 && !departementParCode(codeDept)) {
    throw new Error("Département inconnu : " + codeDept);
  }

  const jeu = prismaJeu();
  const existant = await jeu.animateurPotentiel.findUnique({
    where: { email },
  });
  if (existant) {
    throw new Error(
      "Un animateur utilise déjà cet email (" +
        existant.nom +
        ") : le login BO animateur doit être unique.",
    );
  }

  const anime = await jeu.animateurPotentiel.create({
    data: {
      nom,
      email,
      codeDept: codeDept.length > 0 ? codeDept : null,
      disponibilite: disponibilite.length > 0 ? disponibilite : null,
      statut: "DISPONIBLE",
    },
  });

  revaluerAnimateur(anime.id, null, anime.codeDept);
}

// ADM-1 / ADM-2 / fiche club (R-CLB-11) : affecter un animateur à un
// club. UN SEUL animateur par club : l'affectation REMPLACE la
// colonne (l'ancien animateur, s'il n'anime plus aucun club, repasse
// DISPONIBLE). Rien n'est détruit : l'historique des sessions et des
// affectations du club reste intact.
export async function affecterAnimateur(formData: FormData): Promise<void> {
  await administrateur();
  const animateurId = String(
    formData.get("animateurId") ?? formData.get("cible") ?? "",
  );
  const clubId = String(formData.get("clubId") ?? "").trim();

  if (!animateurId) throw new Error("Animateur cible manquant.");
  if (!clubId) throw new Error("Club cible manquant.");

  const jeu = prismaJeu();
  const [club, animateur] = await Promise.all([
    jeu.club.findUnique({ where: { id: clubId } }),
    jeu.animateurPotentiel.findUnique({ where: { id: animateurId } }),
  ]);
  if (!club) throw new Error("Club introuvable.");
  if (!animateur) throw new Error("Animateur introuvable dans le tampon.");
  if (club.statut === "ARCHIVE") {
    throw new Error("Ce club est archivé : il ne reçoit plus d'animateur.");
  }
  if (animateur.statut === "ECARTE") {
    throw new Error(
      "Cet animateur est écarté (R-CLB-11) : le restaurer avant toute affectation.",
    );
  }

  // Remplacement : l'ancien animateur du club (s'il y en a un) est
  // dépossédé sans destruction ; son statut est recalculé ensuite.
  const ancienId = club.animateurId;
  await jeu.club.update({
    where: { id: club.id },
    data: { animateurId: animateur.id },
  });

  if (ancienId && ancienId !== animateur.id) {
    await recalerStatut(jeu, ancienId);
  }
  await recalerStatut(jeu, animateur.id);

  revaluerAnimateur(animateur.id, club.id, club.codeDept);
  if (ancienId && ancienId !== animateur.id) {
    revalidatePath(`/clubs/animateurs/${ancienId}`);
  }
}

// ADM-2 / fiche club : retirer l'animateur d'un club (la colonne
// repasse null, le club redevient « sans animateur », en alerte sur
// ADM-1). Idempotent. L'animateur repasse DISPONIBLE s'il n'anime
// plus aucun club ; jamais supprimé.
export async function retirerAnimateurClub(formData: FormData): Promise<void> {
  await administrateur();
  const clubId = String(formData.get("clubId") ?? "").trim();

  const jeu = prismaJeu();
  const club = await jeu.club.findUnique({ where: { id: clubId } });
  if (!club) return; // club introuvable : retrait idempotent
  if (!club.animateurId) return; // déjà sans animateur

  const ancienId = club.animateurId;
  await jeu.club.update({
    where: { id: club.id },
    data: { animateurId: null },
  });
  await recalerStatut(jeu, ancienId);

  revaluerAnimateur(ancienId, club.id, club.codeDept);
}

// R-CLB-11 : écarter un animateur du tampon — statut ECARTE, la fiche
// est JAMAIS supprimée (traçabilité). Ses clubs gardent la colonne
// animateurId (l'historique reste affiché) : l'administrateur les
// remplace depuis ADM-2 ou la fiche club. Un animateur écarté ne peut
// plus être affecté tant qu'il n'est pas restauré.
export async function ecarterAnimateur(formData: FormData): Promise<void> {
  await administrateur();
  const animateurId = String(
    formData.get("animateurId") ?? formData.get("cible") ?? "",
  );
  if (!animateurId) throw new Error("Animateur cible manquant.");

  const jeu = prismaJeu();
  const animateur = await jeu.animateurPotentiel.findUnique({
    where: { id: animateurId },
  });
  if (!animateur) throw new Error("Animateur introuvable dans le tampon.");
  if (animateur.statut === "ECARTE") return; // déjà écarté : idempotent

  await jeu.animateurPotentiel.update({
    where: { id: animateurId },
    data: { statut: "ECARTE" },
  });

  revaluerAnimateur(animateurId, null, animateur.codeDept);
}

// R-CLB-11 : restaurer un animateur écarté → DISPONIBLE. Ses anciens
// clubs ne sont pas réaffectés (le retrait a laissé la colonne en
// place : c'est l'administrateur qui décide des remplacements).
export async function restaurerAnimateur(formData: FormData): Promise<void> {
  await administrateur();
  const animateurId = String(
    formData.get("animateurId") ?? formData.get("cible") ?? "",
  );
  if (!animateurId) throw new Error("Animateur cible manquant.");

  const jeu = prismaJeu();
  const animateur = await jeu.animateurPotentiel.findUnique({
    where: { id: animateurId },
  });
  if (!animateur) throw new Error("Animateur introuvable dans le tampon.");
  if (animateur.statut !== "ECARTE") return; // rien à restaurer

  await jeu.animateurPotentiel.update({
    where: { id: animateurId },
    data: { statut: "DISPONIBLE" },
  });

  revaluerAnimateur(animateurId, null, animateur.codeDept);
}
