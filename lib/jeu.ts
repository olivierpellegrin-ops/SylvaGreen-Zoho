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

// Adaptation du payload historique vers le CONTRAT d'entrée du jeu
// (gamePushSchema, brique G1 du chantier 2) : le jeu IGNORE les clés
// inconnues, on traduit donc les champs utiles - produit en productType,
// montantEuros en targetAmountCents, dureeMois en durationMonths,
// triPct en targetIrr, description en descriptionEquipment, synthese en
// descriptionActivity. Les valeurs hors bornes du contrat partent null :
// l'affaire arrive NOUVELLE et sera complétée à l'édition côté jeu (R2/R3).
export function payloadPushJeuDe(p: PayloadJeu): Record<string, unknown> {
  const productType =
    p.produit === "CREDIT_BAIL" ||
      p.produit === "CAPITAL" ||
      p.produit === "PRET_PARTICIPATIF"
      ? p.produit
      : null;
  return {
    zohoDealId: p.zohoDealId,
    name: p.name,
    beneficiary: p.beneficiary,
    region: p.region,
    departement: p.departement,
    ville: p.ville,
    gps: p.gps,
    credibilityNote:
      p.credibilityNote !== null &&
        p.credibilityNote >= 0 &&
        p.credibilityNote <= 20
        ? Math.round(p.credibilityNote)
        : null,
    productType,
    targetAmountCents:
      p.montantEuros !== null &&
        p.montantEuros > 0 &&
        p.montantEuros * 100 <= 10_000_000_000
        ? p.montantEuros * 100
        : null,
    durationMonths:
      p.dureeMois !== null && p.dureeMois >= 12 && p.dureeMois <= 360
        ? p.dureeMois
        : null,
    targetIrr:
      p.triPct !== null && p.triPct >= 0 && p.triPct <= 60
        ? p.triPct
        : null,
    descriptionActivity: p.synthese,
    descriptionEquipment: p.description,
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
