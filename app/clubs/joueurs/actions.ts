"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";

// Brique C6 (chantier « Clubs investisseurs », spec v3.1 §7/§9) —
// actions de rattachement des joueurs du tampon aux clubs, dans le
// back-office ADMINISTRATEUR (D-CLB0b) : écritures dans la base du jeu
// via le second client Prisma (prismaJeu), sur les tables posées en C1.
//
// Règles transportées ici (R-CLB-6 à R-CLB-8) :
//   - R-CLB-6 : un joueur du tampon est rattaché à UN club principal
//     (club de son département par défaut) et peut être invité dans
//     d'autres clubs ; en mode SIMULATION le rattachement hors
//     département reste libre (simple indication visuelle) ;
//   - R-CLB-7 : un joueur n'est JAMAIS supprimé du tampon — « Écarter »
//     pose le statut ECARTE et retire ses rattachements, « Restaurer »
//     le ramène DISPONIBLE ;
//   - R-CLB-8 : l'invitation pose un ClubMembre INVITE non principal ;
//     elle n'émet AUCUN email ici (l'envoi des invitations arrive avec
//     la brique C10), et le rattachement principal peut être posé
//     directement sans invitation.
//
// Conventions des formulaires (pattern C3 : actions void + throw) :
//   - le joueur visé vient du bouton cliqué `name="cible"` ou d'un
//     champ `joueurId` (select) ; le club `clubId` (hidden/select),
//     sinon le select `club_<id du joueur>` de la ligne (CLB-4), sinon
//     le club de son département (premier ANIME, sinon premier club).

async function administrateur(): Promise<string> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  return session.user?.name ?? "Administrateur";
}

function revaluerJoueur(joueurId: string, clubDept: string | null, clubId: string | null) {
  revalidatePath("/clubs");
  revalidatePath("/clubs/joueurs");
  revalidatePath(`/clubs/joueurs/${joueurId}`);
  revalidatePath("/clubs/console");
  if (clubDept) revalidatePath(`/clubs/dept/${clubDept}`);
  if (clubId) revalidatePath(`/clubs/club/${clubId}`);
}

// Club de rattachement par défaut du joueur : premier club ANIME de son
// département, sinon premier club non archivé, sinon rien (le joueur
// sans département ne peut pas être rattaché sans club explicite).
async function clubParDefaut(
  jeu: ReturnType<typeof prismaJeu>,
  codeDept: string | null,
) {
  if (!codeDept) return null;
  const clubs = await jeu.club.findMany({
    where: { codeDept, statut: { not: "ARCHIVE" } },
    orderBy: { createdAt: "asc" },
  });
  return clubs.find((c) => c.statut === "ANIME") ?? clubs[0] ?? null;
}

// Cœur du rattachement (R-CLB-6) : un seul club principal par joueur.
// Réutilisé par rattacherJoueur (formulaire de ligne/fiche) et
// rattacherSelection (action groupée du tampon CLB-4).
async function rattacherInterne(
  jeu: ReturnType<typeof prismaJeu>,
  qui: string,
  joueurId: string,
  clubId: string | null,
) {
  const joueur = await jeu.joueurPotentiel.findUnique({
    where: { id: joueurId },
  });
  if (!joueur) throw new Error("Joueur introuvable dans le tampon.");
  if (joueur.statut === "ECARTE") {
    throw new Error(
      "Ce joueur est écarté (R-CLB-7) : le restaurer avant tout rattachement.",
    );
  }

  let club = clubId
    ? await jeu.club.findUnique({ where: { id: clubId } })
    : null;
  if (!club) club = await clubParDefaut(jeu, joueur.codeDept);
  if (!club) {
    throw new Error(
      "Aucun club actif sur le département de ce joueur — créer le club ou compléter le département côté Zoho.",
    );
  }
  if (club.statut === "ARCHIVE") {
    throw new Error("Ce club est archivé : il ne reçoit plus de membre.");
  }

  const principal = await jeu.clubMembre.findFirst({
    where: {
      joueurId,
      principal: true,
      statut: { notIn: ["SORTI", "BLOQUE"] },
    },
    include: { club: true },
  });
  if (principal && principal.clubId !== club.id) {
    throw new Error(
      `Déjà membre de « ${principal.club.nom} » : retirer ce rattachement (ou poser une invitation) avant d'en créer un autre.`,
    );
  }

  await jeu.clubMembre.upsert({
    where: { clubId_joueurId: { clubId: club.id, joueurId } },
    create: {
      clubId: club.id,
      joueurId,
      role: "MEMBRE",
      principal: true,
      statut: "ACTIF",
      rattachePar: qui,
    },
    // Une invitation en attente devient un rattachement principal ;
    // re-rattacher un membre est idempotent (R-CLB-4).
    update: {
      role: "MEMBRE",
      principal: true,
      statut: "ACTIF",
      rattachePar: qui,
      rattacheAt: new Date(),
    },
  });
  await jeu.joueurPotentiel.update({
    where: { id: joueurId },
    data: { statut: "AFFECTE" },
  });

  return { club, joueur };
}

// CLB-4 / CLB-5 / CLB-6 / CLB-2 : rattacher un joueur (club explicite
// ou club de son département). R-CLB-6.
export async function rattacherJoueur(formData: FormData): Promise<void> {
  const qui = await administrateur();
  const joueurId = String(formData.get("cible") ?? formData.get("joueurId") ?? "");
  const clubId = String(formData.get("clubId") ?? "").trim();
  const clubLigne = String(formData.get(`club_${joueurId}`) ?? "").trim();

  if (!joueurId) throw new Error("Joueur cible manquant.");

  const jeu = prismaJeu();
  const { club } = await rattacherInterne(
    jeu,
    qui,
    joueurId,
    clubId || clubLigne || null,
  );

  revaluerJoueur(joueurId, club.codeDept, club.id);
}

// CLB-4 : rattacher en masse la sélection cochée, chaque joueur à son
// club de département. Best-effort : les lignes en erreur (sans club sur
// le dept, déjà membres ailleurs…) sont ignorées, le reste est traité.
export async function rattacherSelection(formData: FormData): Promise<void> {
  const qui = await administrateur();
  const ids = formData.getAll("ids").map(String).filter(Boolean);
  if (ids.length === 0) {
    throw new Error("Aucun joueur coché dans le tampon.");
  }

  const jeu = prismaJeu();
  let dernierEchec: Error | null = null;
  for (const id of ids) {
    try {
      const { club } = await rattacherInterne(jeu, qui, id, null);
      revaluerJoueur(id, club.codeDept, club.id);
    } catch (e) {
      dernierEchec = e instanceof Error ? e : new Error(String(e));
    }
  }
  if (dernierEchec) {
    // Les rattachements possibles ont été appliqués ; l'erreur du
    // dernier joueur bloqué est remontée pour expliquer les lignes
    // restées disponibles.
    throw new Error(
      `Sélection traitée au mieux — au moins un joueur n'a pas pu être rattaché : ${dernierEchec.message}`,
    );
  }
}

// Retirer un rattachement (principal ou invitation). Si le joueur n'a
// plus AUCUN membre actif, il repasse DISPONIBLE (jamais ECARTE : cet
// état ne se pose que par Écarter, R-CLB-7).
export async function retirerRattachement(formData: FormData): Promise<void> {
  await administrateur();
  const membreId = String(formData.get("membreId") ?? "");

  const jeu = prismaJeu();
  const membre = await jeu.clubMembre.findUnique({
    where: { id: membreId },
    include: { club: true, joueur: true },
  });
  if (!membre) return; // retrait idempotent

  await jeu.clubMembre.delete({ where: { id: membreId } });

  const restants = await jeu.clubMembre.count({
    where: { joueurId: membre.joueurId, statut: { notIn: ["SORTI", "BLOQUE"] } },
  });
  if (restants === 0 && membre.joueur.statut !== "ECARTE") {
    await jeu.joueurPotentiel.update({
      where: { id: membre.joueurId },
      data: { statut: "DISPONIBLE" },
    });
  }

  revaluerJoueur(membre.joueurId, membre.club.codeDept, membre.clubId);
}

// R-CLB-8 : inviter un joueur dans un AUTRE club (ClubMembre INVITE,
// non principal, idempotent). Aucun email n'est émis ici (brique C10).
export async function inviterJoueur(formData: FormData): Promise<void> {
  const qui = await administrateur();
  const joueurId = String(formData.get("cible") ?? formData.get("joueurId") ?? "");
  const clubId = String(formData.get("clubId") ?? "").trim();
  const clubLigne = String(formData.get(`club_${joueurId}`) ?? "").trim();
  const cible = clubId || clubLigne;

  if (!joueurId) throw new Error("Joueur cible manquant.");
  if (!cible) throw new Error("Club cible manquant pour l'invitation.");

  const jeu = prismaJeu();
  const [joueur, club] = await Promise.all([
    jeu.joueurPotentiel.findUnique({ where: { id: joueurId } }),
    jeu.club.findUnique({ where: { id: cible } }),
  ]);
  if (!joueur) throw new Error("Joueur introuvable dans le tampon.");
  if (!club) throw new Error("Club cible introuvable.");
  if (club.statut === "ARCHIVE") {
    throw new Error("Ce club est archivé : il ne reçoit plus de membre.");
  }
  if (joueur.statut === "ECARTE") {
    throw new Error("Ce joueur est écarté (R-CLB-7) : le restaurer d'abord.");
  }

  const principal = await jeu.clubMembre.findFirst({
    where: {
      joueurId,
      principal: true,
      statut: { notIn: ["SORTI", "BLOQUE"] },
    },
  });
  if (principal && principal.clubId === club.id) {
    throw new Error(
      "Ce joueur est déjà membre principal de ce club — l'invitation concerne un autre club (R-CLB-8).",
    );
  }

  await jeu.clubMembre.upsert({
    where: { clubId_joueurId: { clubId: club.id, joueurId } },
    create: {
      clubId: club.id,
      joueurId,
      role: "MEMBRE",
      principal: false,
      statut: "INVITE",
      rattachePar: qui,
    },
    // Invitation déjà posée : idempotent, sans écrasement d'un
    // rattachement principal éventuellement posé entre-temps.
    update: { statut: "INVITE", principal: false, rattachePar: qui },
  });

  revaluerJoueur(joueurId, club.codeDept, club.id);
}

// Annuler une invitation en attente (le membre doit être une
// invitation non principale ; un rattachement principal se retire par
// retirerRattachement).
export async function annulerInvitation(formData: FormData): Promise<void> {
  await administrateur();
  const membreId = String(formData.get("membreId") ?? "");

  const jeu = prismaJeu();
  const membre = await jeu.clubMembre.findUnique({
    where: { id: membreId },
    include: { club: true },
  });
  if (!membre) return; // annulation idempotente
  if (membre.principal || membre.statut !== "INVITE") {
    throw new Error(
      "Cette ligne n'est pas une invitation en attente (R-CLB-8).",
    );
  }

  await jeu.clubMembre.delete({ where: { id: membreId } });

  revaluerJoueur(membre.joueurId, membre.club.codeDept, membre.clubId);
}

// R-CLB-7 : écarter un joueur — statut ECARTE + retrait de tous ses
// rattachements. La fiche du tampon n'est JAMAIS supprimée (l'historique
// de prospection reste intangible, la clé Zoho est conservée).
export async function ecarterJoueur(formData: FormData): Promise<void> {
  await administrateur();
  const joueurId = String(formData.get("cible") ?? formData.get("joueurId") ?? "");
  if (!joueurId) throw new Error("Joueur cible manquant.");

  const jeu = prismaJeu();
  const joueur = await jeu.joueurPotentiel.findUnique({
    where: { id: joueurId },
  });
  if (!joueur) throw new Error("Joueur introuvable dans le tampon.");
  if (joueur.statut === "ECARTE") return; // déjà écarté : idempotent

  await jeu.joueurPotentiel.update({
    where: { id: joueurId },
    data: { statut: "ECARTE" },
  });
  await jeu.clubMembre.deleteMany({ where: { joueurId } });

  revaluerJoueur(joueurId, joueur.codeDept, null);
}

// CLB-4 : écarter en masse la sélection cochée (best-effort, R-CLB-7).
export async function ecarterSelection(formData: FormData): Promise<void> {
  await administrateur();
  const ids = formData.getAll("ids").map(String).filter(Boolean);
  if (ids.length === 0) {
    throw new Error("Aucun joueur coché dans le tampon.");
  }

  const jeu = prismaJeu();
  for (const joueurId of ids) {
    const joueur = await jeu.joueurPotentiel.findUnique({
      where: { id: joueurId },
    });
    if (!joueur || joueur.statut === "ECARTE") continue;
    await jeu.joueurPotentiel.update({
      where: { id: joueurId },
      data: { statut: "ECARTE" },
    });
    await jeu.clubMembre.deleteMany({ where: { joueurId } });
    revaluerJoueur(joueurId, joueur.codeDept, null);
  }
}

// R-CLB-7 : restaurer un joueur écarté → DISPONIBLE (ses anciens
// rattachements ont été retirés à l'écartement, il se rattache de
// nouveau via Rattacher).
export async function restaurerJoueur(formData: FormData): Promise<void> {
  await administrateur();
  const joueurId = String(formData.get("cible") ?? formData.get("joueurId") ?? "");
  if (!joueurId) throw new Error("Joueur cible manquant.");

  const jeu = prismaJeu();
  const joueur = await jeu.joueurPotentiel.findUnique({
    where: { id: joueurId },
  });
  if (!joueur) throw new Error("Joueur introuvable dans le tampon.");
  if (joueur.statut !== "ECARTE") return; // rien à restaurer

  await jeu.joueurPotentiel.update({
    where: { id: joueurId },
    data: { statut: "DISPONIBLE" },
  });

  revaluerJoueur(joueurId, joueur.codeDept, null);
}

// C8 (R-CLB-10, D-CLB7) : valider le KYC d'un joueur du tampon —
// l'administrateur confirme la transition SOUMIS → VALIDE du compte
// User rapproché par email (§5), après contrôle de l'identité. Le
// contrôle réel du prestataire externe (vérification de l'IBAN et
// des pièces) est hors périmètre : l'IBAN du jeu reste une simulation.
export async function validerKycJoueur(formData: FormData): Promise<void> {
  await administrateur();
  const joueurId = String(formData.get("joueurId") ?? "");
  if (!joueurId) throw new Error("Joueur cible manquant.");

  const jeu = prismaJeu();
  const joueur = await jeu.joueurPotentiel.findUnique({
    where: { id: joueurId },
  });
  if (!joueur) throw new Error("Joueur introuvable dans le tampon.");

  const user = await jeu.user.findFirst({
    where: { email: { equals: joueur.email, mode: "insensitive" } },
  });
  if (!user) {
    throw new Error(
      "Aucun compte joueur rapproché par email : le joueur doit d'abord s'inscrire côté jeu.",
    );
  }
  if (user.kycStatut === "VALIDE") return; // déjà validé : idempotent
  if (user.kycStatut !== "SOUMIS") {
    throw new Error(
      "KYC non soumis : le joueur saisit son IBAN depuis ses paramètres côté jeu.",
    );
  }

  // Stub prestataire (D-CLB7) : la vérification réelle de l'IBAN et
  // des pièces se branchera ici ; la validation manuelle pose la date.
  await jeu.user.update({
    where: { id: user.id },
    data: { kycStatut: "VALIDE", kycValideAt: new Date() },
  });

  revaluerJoueur(joueurId, joueur.codeDept, null);
}
