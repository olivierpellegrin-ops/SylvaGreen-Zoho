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
  coutsSpvEuros: number | null;
  fraisMontageEuros: number | null;
  montantFinanceEuros: number | null;
  ratioApportPct: number | null;
  apportSpvEuros: number | null;
  apportClientEuros: number | null;
  collecteClubEuros: number | null;
  collectePct: number | null;
  // Moteur SPV (21/12) : loyers réels du chiffrage et part de la marge
  // revenant au club (partage 50/50 Lesbats, défaut 50).
  loyerClientEuros: number | null;
  loyerBanqueEuros: number | null;
  vrEuros: number | null;
  clubMarginPct: number | null;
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
  coutsSpvCents: number | null;
  fraisMontageCents: number | null;
  montantFinanceCents: number | null;
  ratioApportPct: number | null;
  apportSpvCents: number | null;
  apportClientCents: number | null;
  collecteClubCents: number | null;
  collectePct: number | null;
  // Moteur SPV (21/12) : loyers réels (loyer client lu au CRM, loyer
  // bancaire calculé à la synchro par annuité, VR) et part club.
  loyerClientCents: number | null;
  loyerBanqueCents: number | null;
  vrCents: number | null;
  clubMarginPct: number | null;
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
    coutsSpvEuros: a.coutsSpvCents != null ? Math.round(a.coutsSpvCents / 100) : null,
    fraisMontageEuros:
      a.fraisMontageCents != null ? Math.round(a.fraisMontageCents / 100) : null,
    montantFinanceEuros:
      a.montantFinanceCents != null ? Math.round(a.montantFinanceCents / 100) : null,
    ratioApportPct: a.ratioApportPct,
    apportSpvEuros: a.apportSpvCents != null ? Math.round(a.apportSpvCents / 100) : null,
    apportClientEuros:
      a.apportClientCents != null ? Math.round(a.apportClientCents / 100) : null,
    collecteClubEuros:
      a.collecteClubCents != null ? Math.round(a.collecteClubCents / 100) : null,
    collectePct: a.collectePct,
    loyerClientEuros:
      a.loyerClientCents != null ? Math.round(a.loyerClientCents / 100) : null,
    loyerBanqueEuros:
      a.loyerBanqueCents != null ? Math.round(a.loyerBanqueCents / 100) : null,
    vrEuros: a.vrCents != null ? Math.round(a.vrCents / 100) : null,
    clubMarginPct: a.clubMarginPct,
  };
}

// Traduction du libellé CRM « Type de produit » vers l'énumération du
// jeu (bug 21/12 « montant 642 703 au lieu de l'apport ») : le CRM dit
// « Location/Cession » (crédit-bail) ou « Prise de capital », JAMAIS
// CREDIT_BAIL/CAPITAL — sans cette table, le payload ET le recalage
// prenaient les affaires pour des affaires SANS type : productType
// null au jeu et base de souscription repliée sur le prix HT au lieu
// de l'apport SPV. Normalisation sans accents ni séparateurs, ordre
// participatif > capital > location (un libellé inconnu reste null,
// l'affaire est à typer à l'édition).
export function produitVersType(
  produit: string | null
): "CREDIT_BAIL" | "CAPITAL" | "PRET_PARTICIPATIF" | null {
  if (produit === null) return null;
  if (
    produit === "CREDIT_BAIL" ||
    produit === "CAPITAL" ||
    produit === "PRET_PARTICIPATIF"
  ) {
    return produit;
  }
  const norm = produit
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  if (norm.includes("participatif") || norm.includes("particip")) {
    return "PRET_PARTICIPATIF";
  }
  if (norm.includes("capital")) return "CAPITAL";
  if (
    norm.includes("location") ||
    norm.includes("cession") ||
    norm.includes("creditbail")
  ) {
    return "CREDIT_BAIL";
  }
  return null;
}

// Adaptation du payload historique vers le CONTRAT d'entrée du jeu
// (gamePushSchema, brique G1 du chantier 2) : le jeu IGNORE les clés
// inconnues, on traduit donc les champs utiles - produit en productType,
// dureeMois en durationMonths, triPct en targetIrr, description en
// descriptionEquipment, synthese en descriptionActivity. Les valeurs
// hors bornes du contrat partent null : l'affaire arrive NOUVELLE et
// sera complétée à l'édition côté jeu (R2/R3).
// FO-3 (D4/D5 actés, spec chaine-apport-holding) : quand l'affaire
// porte son montage SPV, la base de souscription du jeu devient
// l'APPORT (targetAmountCents = contributionCents) au lieu du prix
// HT de l'équipement - les joueurs souscrivent des blocs de 10 % de
// l'apport, conformes au montage réel ; le prix HT part dans
// equipmentAmountCents. Sans montage (affaire non chiffrée), le prix
// HT reste la base, comme avant.
export function payloadPushJeuDe(p: PayloadJeu): Record<string, unknown> {
  // Libellé CRM traduit (21/12) : « Location/Cession » → CREDIT_BAIL,
  // « Prise de capital » → CAPITAL — les strictes égalités d'avant ne
  // matchaient JAMAIS, productType partait null à chaque push.
  const productType = produitVersType(p.produit);
  const equipmentCents =
    p.montantEuros !== null &&
      p.montantEuros > 0 &&
      p.montantEuros * 100 <= 10_000_000_000
      ? p.montantEuros * 100
      : null;
  const apportCents =
    p.apportSpvEuros !== null &&
      p.apportSpvEuros > 0 &&
      p.apportSpvEuros * 100 <= 10_000_000_000
      ? p.apportSpvEuros * 100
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
    // FO-3 + D6 (21/12) : l'apport du montage est la base de souscription
    // UNIQUEMENT en crédit-bail ; capital et prêt participatif souscrivent
    // la LEVÉE / le PRÊT entier (repli croisé si un montant manque, une
    // affaire non chiffrée garde le prix HT comme avant).
    targetAmountCents:
      productType === "CREDIT_BAIL"
        ? apportCents ?? equipmentCents
        : equipmentCents ?? apportCents,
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
    // Montage SPV (économie réelle, barème Optim. acté 18/12) : le jeu ignore
    // les clés inconnues tant que le contrat G1 n'est pas étendu (chantier 2).
    spvCostCents: p.coutsSpvEuros !== null ? p.coutsSpvEuros * 100 : null,
    spvFeesCents: p.fraisMontageEuros !== null ? p.fraisMontageEuros * 100 : null,
    financedAmountCents:
      p.montantFinanceEuros !== null ? p.montantFinanceEuros * 100 : null,
    contributionRatioPct:
      p.ratioApportPct !== null && p.ratioApportPct >= 0 && p.ratioApportPct <= 100
        ? p.ratioApportPct
        : null,
    contributionCents: p.apportSpvEuros !== null ? p.apportSpvEuros * 100 : null,
    clientContributionCents:
      p.apportClientEuros !== null ? p.apportClientEuros * 100 : null,
    clubRaiseCents: p.collecteClubEuros !== null ? p.collecteClubEuros * 100 : null,
    clubRaisePct:
      p.collectePct !== null && p.collectePct >= 0 && p.collectePct <= 100
        ? p.collectePct
        : null,
    // FO-3 : prix de l'équipement HT, affiché par le jeu dans la
    // section « Apport à souscrire » (montant financé = équipement +
    // frais de montage refacturés).
    equipmentAmountCents: equipmentCents,
    // Moteur SPV (21/12) : loyers réels du montage + part de la marge
    // revenant au club (défaut 50, partage 50/50 Lesbats). Transportés
    // dès maintenant ; le jeu ignore ces clés tant que son contrat G1
    // n'est pas étendu (jeu v3.16.0, brique « moteur SPV » lot 2).
    loyerClientCents:
      p.loyerClientEuros !== null &&
        p.loyerClientEuros > 0 &&
        p.loyerClientEuros * 100 <= 10_000_000_000
        ? p.loyerClientEuros * 100
        : null,
    loyerBanqueCents:
      p.loyerBanqueEuros !== null &&
        p.loyerBanqueEuros > 0 &&
        p.loyerBanqueEuros * 100 <= 10_000_000_000
        ? p.loyerBanqueEuros * 100
        : null,
    vrCents:
      p.vrEuros !== null &&
        p.vrEuros >= 0 &&
        p.vrEuros * 100 <= 10_000_000_000
        ? p.vrEuros * 100
        : null,
    clubMarginPct:
      p.clubMarginPct !== null && p.clubMarginPct >= 0 && p.clubMarginPct <= 100
        ? p.clubMarginPct
        : null,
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
