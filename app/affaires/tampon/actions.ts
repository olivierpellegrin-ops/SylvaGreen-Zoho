"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  chercherDealsBalise,
  ficheCompte,
  montantCents,
  zohoConfigured,
  dealName,
  type ZohoDeal,
} from "@/lib/zoho";

const TAG = "Carbon-Stop";

interface Ligne {
  zohoDealId: string;
  name: string;
  beneficiary: string;
  region: string | null;
  siren: string | null;
  etape: string | null;
  produit: string | null;
  amountCents: number | null;
  description: string | null;
}

async function versLigne(d: ZohoDeal): Promise<Ligne> {
  const compte = d.Account_Name?.id ? await ficheCompte(d.Account_Name.id) : null;
  return {
    zohoDealId: d.id,
    name: dealName(d),
    beneficiary: compte?.nom ?? d.Account_Name?.name ?? "—",
    region: compte?.region ?? null,
    siren: compte?.siren ?? null,
    etape: d.Stage ?? null,
    produit: d.Type ?? null,
    amountCents: montantCents(d.Amount),
    description: d.Description ?? null,
  };
}

// A3 : synchro du tampon Zoho (Deals balisés « Carbon-Stop »).
// - upsert par zohoDealId (affaire listée UNE fois)
// - un champ suivi qui change => MAJ Zoho : analyse marquée obsolète
// - jamais de suppression (archivage motivé ailleurs)
// - audit systématique
export async function synchroniserTamponAction() {
  const session = await auth();
  if (!session) redirect("/login");

  if (!zohoConfigured()) redirect("/affaires/tampon?sync=absent");

  let lignes: Ligne[];
  try {
    const deals = await chercherDealsBalise(TAG);
    lignes = await Promise.all(deals.map(versLigne));
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 120) : "erreur inconnue";
    redirect(`/affaires/tampon?sync=erreur&msg=${encodeURIComponent(msg)}`);
  }

  let nouvelles = 0;
  let maj = 0;

  for (const l of lignes) {
    const existing = await prisma.affaire.findUnique({ where: { zohoDealId: l.zohoDealId } });
    if (!existing) {
      await prisma.affaire.create({
        data: {
          zohoDealId: l.zohoDealId,
          name: l.name,
          beneficiary: l.beneficiary,
          region: l.region,
          siren: l.siren,
          etape: l.etape,
          produit: l.produit,
          amountCents: l.amountCents,
          description: l.description,
          status: "NOUVELLE",
          zohoUpdatedAt: new Date(),
        },
      });
      nouvelles++;
      continue;
    }
    const changements =
      existing.name !== l.name ||
      existing.beneficiary !== l.beneficiary ||
      existing.etape !== l.etape ||
      existing.produit !== l.produit ||
      existing.amountCents !== l.amountCents ||
      (existing.region ?? null) !== l.region ||
      (existing.siren ?? null) !== l.siren ||
      (existing.description ?? null) !== l.description;
    if (changements) {
      await prisma.affaire.update({
        where: { id: existing.id },
        data: {
          name: l.name,
          beneficiary: l.beneficiary,
          region: l.region,
          siren: l.siren,
          etape: l.etape,
          produit: l.produit,
          amountCents: l.amountCents,
          description: l.description,
          analysisObsolete: true, // R-STAT-5
          zohoUpdatedAt: new Date(),
        },
      });
      maj++;
    }
  }

  await prisma.auditLog.create({
    data: {
      action: "SYNC_TAMPON",
      actor: "administrateur",
      meta: { vues: lignes.length, nouvelles, maj },
    },
  });

  revalidatePath("/affaires/tampon");
  revalidatePath("/affaires");
  redirect(`/affaires/tampon?sync=ok&n=${lignes.length}`);
}
