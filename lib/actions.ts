"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { lireTamponZoho } from "@/lib/zoho";

// Brique A3 — synchro du tampon Zoho : Deals balisés « Carbon-Stop » du
// pipeline « Refinancement ». Idempotent, JAMAIS de suppression (archivage
// motivé uniquement) : upsert par zohoDealId unique. Sur modification
// constatée : badge MAJ Zoho + analyse marquée obsolète (R-STAT-5).
// Chaque passage est journalisé (AuditLog SYNC_TAMPON), succès comme échec.

export async function synchroniserTampon(): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");

  type MetaSynchro = {
    totales?: number;
    creees?: number;
    misesAJour?: number;
    inchangees?: number;
    erreur?: string;
  };
  let meta: MetaSynchro = {};
  try {
    const deals = await lireTamponZoho();
    let creees = 0;
    let misesAJour = 0;
    let inchangees = 0;
    for (const d of deals) {
      const existante = await prisma.affaire.findUnique({
        where: { zohoDealId: d.zohoDealId },
      });
      if (!existante) {
        await prisma.affaire.create({
          data: {
            zohoDealId: d.zohoDealId,
            name: d.name,
            beneficiary: d.beneficiary,
            etape: d.etape,
            produit: d.produit,
            amountCents: d.amountCents,
            durationMonths: d.durationMonths,
            financeur: d.financeur,
            description: d.description,
            zohoUpdatedAt: new Date(),
          },
        });
        creees++;
        continue;
      }
      const modifiee =
        existante.name !== d.name ||
        existante.beneficiary !== d.beneficiary ||
        existante.etape !== d.etape ||
        existante.produit !== d.produit ||
        existante.amountCents !== d.amountCents ||
        existante.durationMonths !== d.durationMonths ||
        existante.financeur !== d.financeur ||
        existante.description !== d.description;
      if (!modifiee) {
        inchangees++;
        continue;
      }
      await prisma.affaire.update({
        where: { id: existante.id },
        data: {
          name: d.name,
          beneficiary: d.beneficiary,
          etape: d.etape,
          produit: d.produit,
          amountCents: d.amountCents,
          durationMonths: d.durationMonths,
          financeur: d.financeur,
          description: d.description,
          analysisObsolete: true,
          zohoUpdatedAt: new Date(),
        },
      });
      misesAJour++;
    }
    meta = { totales: deals.length, creees, misesAJour, inchangees };
  } catch (e) {
    meta = { erreur: e instanceof Error ? e.message : String(e) };
  }

  await prisma.auditLog.create({
    data: {
      action: "SYNC_TAMPON",
      actor: session.user?.name ?? "administrateur",
      meta,
    },
  });

  revalidatePath("/affaires");
  revalidatePath("/affaires/tampon");
}
