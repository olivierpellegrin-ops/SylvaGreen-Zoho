"use server";

import { randomInt } from "crypto";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { prismaJeu } from "@/lib/dbJeu";

// Brique C10b (spec clubs v3.1 §12) — actions de l'écran
// « Administrateur » du BO Zoho : génération et régénération des codes
// d'activation des clubs (R-CLB-12) et des codes animateurs (§8-ter),
// réactivation des membres bloqués (R-CLB-14 : SEUL l'administrateur
// réactive), consignation des relances d'espace joueur (journal SANS
// envoi réel — la brique T1 branchera l'envoi) et bascule minimale
// simulation / actif. Écritures clubs dans la base du jeu via
// prismaJeu (D-CLB0b) ; journal des relances dans l'AuditLog du BO.
//
// Pattern C3 : actions void + throw (le message remonte à l'écran).

// Alphabet sans caractères ambigus (pas de I, O, 0, 1) : un code lu
// au téléphone ou recopié ne peut pas être confondu. 6 caractères.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function administrateur(): Promise<string> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  return session.user?.name ?? "Administrateur";
}

function codeAuHasard(): string {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

// R-CLB-12 : le code d'activation est UNIQUE par club — la collision
// ( improbable à 34^6 ≈ 1,25 milliard ) est retentée.
export async function genererCodeClub(formData: FormData) {
  await administrateur();
  const clubId = formData.get("clubId")?.toString() ?? "";
  const jeu = prismaJeu();
  const club = await jeu.club.findUnique({ where: { id: clubId } });
  if (!club) throw new Error("Club introuvable dans la base du jeu.");

  for (let essai = 0; essai < 10; essai++) {
    const code = codeAuHasard();
    const pris = await jeu.club.findUnique({ where: { activationCode: code } });
    if (pris && pris.id !== club.id) continue;
    await jeu.club.update({
      where: { id: club.id },
      data: { activationCode: code },
    });
    revalidatePath("/administrateur");
    return;
  }
  throw new Error("Collision de code improbable : réessayez.");
}

// Code animateur personnel (§8-ter) : login du BO animateur « Mon
// club » avec l'email. UNIQUE par animateur, même retente.
export async function genererCodeAnimateur(formData: FormData) {
  await administrateur();
  const animateurId = formData.get("animateurId")?.toString() ?? "";
  const jeu = prismaJeu();
  const animateur = await jeu.animateurPotentiel.findUnique({
    where: { id: animateurId },
  });
  if (!animateur) throw new Error("Animateur introuvable dans le tampon.");
  if (animateur.statut === "ECARTE") {
    throw new Error("Cet animateur est écarté : restaurez-le avant.");
  }

  for (let essai = 0; essai < 10; essai++) {
    const code = codeAuHasard();
    const pris = await jeu.animateurPotentiel.findUnique({
      where: { codeAnimateur: code },
    });
    if (pris && pris.id !== animateur.id) continue;
    await jeu.animateurPotentiel.update({
      where: { id: animateur.id },
      data: { codeAnimateur: code },
    });
    revalidatePath("/administrateur");
    revalidatePath("/clubs/animateurs");
    return;
  }
  throw new Error("Collision de code improbable : réessayez.");
}

// R-CLB-14 : seul l'ADMINISTRATEUR réactive un membre bloqué. Le
// statut repasse ACTIF ; le motif, la date et l'auteur du blocage
// RESTENT dans la ligne (traçabilité, jamais effacés).
export async function reactiverMembre(formData: FormData) {
  await administrateur();
  const membreId = formData.get("membreId")?.toString() ?? "";
  const jeu = prismaJeu();
  const membre = await jeu.clubMembre.findUnique({ where: { id: membreId } });
  if (!membre) throw new Error("Membre introuvable dans la base du jeu.");
  if (membre.statut !== "BLOQUE") return;

  await jeu.clubMembre.update({
    where: { id: membre.id },
    data: { statut: "ACTIF" },
  });
  revalidatePath("/administrateur");
  revalidatePath("/clubs/joueurs");
}

// Relance d'espace joueur : JOURNAL uniquement (arbitrage du 11/12 —
// l'envoi réel des emails arrive avec la brique T1). Chaque relance
// consignée dans l'AuditLog du BO (action RELANCE_ESPACE), lisible
// dans le fil de l'écran Administrateur.
export async function consignerRelance(formData: FormData) {
  const qui = await administrateur();
  const email = (formData.get("email")?.toString() ?? "").trim().toLowerCase();
  if (!email) throw new Error("Email manquant.");

  await prisma.auditLog.create({
    data: {
      action: "RELANCE_ESPACE",
      actor: qui,
      meta: { email, canal: "email", note: "relance espace joueur" },
    },
  });
  revalidatePath("/administrateur");
}

// Bascule minimale simulation / actif : le mode vit dans GameConfig
// (clé "mode"). La bascule ne déclenche RIEN d'autre ici — les
// mécanismes du mode actif (souscriptions réelles, prestataire)
// arrivent avec la brique T ; cet état est la référence affichée.
export async function basculerMode() {
  await administrateur();
  const config = await prisma.gameConfig.findUnique({ where: { key: "mode" } });
  const actuel = config?.value ?? "SIMULATION";
  const suivant = actuel === "SIMULATION" ? "ACTIF" : "SIMULATION";
  await prisma.gameConfig.upsert({
    where: { key: "mode" },
    create: { key: "mode", value: suivant },
    update: { value: suivant },
  });
  revalidatePath("/administrateur");
}
