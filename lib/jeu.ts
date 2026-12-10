import { prisma } from "@/lib/db";

// Brique A5 — contrat « affaire prête à simuler » consommé par le back-office
// du jeu (chantier 2). Idempotence par unicité de zohoDealId. Les champs
// inconnus restent null : l'affaire arrive NOUVELLE côté jeu et sera
// complétée à l'édition. Le financeur figure dans le payload (affichage
// frontoffice demandé par Olivier, cf. A3 étendu). C0 (spec clubs v3.1 §3) :
// departement (maille départementale des clubs, bloquant côté tampon) /
// ville / gps ("lat,lng") lus sur le compte bénéficiaire à la synchro.

export interface PayloadJeu {
  zohoDealId: string;
  name: string;
  beneficiary: string;
  region: string | null;
  departement: string | null;
  ville: string | null;
  gps: string | null;
  financeur: string | null;
  credibilityNote: number | null;
  description: string | null;
  synthese: string | null;
  produit: string | null;
  montantEuros: number | null;
  dureeMois: number | null;
  triPct: number | null;
}

// Construit le payload depuis une ligne Affaire (avec sa dernière analyse).
export function payloadJeuDe(a: {
  zohoDealId: string;
  name: string;
  beneficiary: string;
  region: string | null;
  departement: string | null;
  ville: string | null;
  gps: string | null;
  financeur: string | null;
  produit: string | null;
  amountCents: number | null;
  durationMonths: number | null;
  triPct: number | null;
  description: string | null;
  analyses: { note: number; report: unknown }[];
}): PayloadJeu {
  const last = a.analyses[0];
  let synthese: string | null = null;
  if (last && typeof last.report === "object" && last.report !== null) {
    const s = (last.report as { synthese?: unknown }).synthese;
    if (typeof s === "string" && s.trim()) synthese = s;
  }
  return {
    zohoDealId: a.zohoDealId,
    name: a.name,
    beneficiary: a.beneficiary,
    region: a.region,
    departement: a.departement,
    ville: a.ville,
    gps: a.gps,
    financeur: a.financeur,
    credibilityNote: last ? last.note : null,
    description: a.description,
    synthese,
    produit: a.produit,
    montantEuros: a.amountCents != null ? Math.round(a.amountCents / 100) : null,
    dureeMois: a.durationMonths,
    triPct: a.triPct,
  };
}

// Sélection à l'écran BOA-7 : affaires SELECTIONNEE (prêtes) et ENVOYEE
// (déjà poussées, conservées pour lecture du payload historique).
export interface LigneEnvoi {
  id: string;
  name: string;
  zohoDealId: string;
  envoyee: boolean;
  payload: PayloadJeu;
}

export async function selectionPourEnvoi(): Promise<LigneEnvoi[]> {
  const rows = await prisma.affaire.findMany({
    where: { status: { in: ["SELECTIONNEE", "ENVOYEE"] } },
    orderBy: { createdAt: "asc" },
    include: { analyses: { orderBy: { createdAt: "desc" } as const, take: 1 } },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    zohoDealId: r.zohoDealId,
    envoyee: r.status === "ENVOYEE",
    payload: payloadJeuDe(r),
  }));
}
