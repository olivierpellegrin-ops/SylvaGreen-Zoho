import { prisma } from "@/lib/db";
import { euros, months, pct } from "@/lib/format";
import type { PosteScore } from "@/lib/demo";

// Vue affichable d'une affaire (sérialisable vers les composants).
export interface AffaireView {
  id: string;
  zohoDealId: string;
  name: string;
  beneficiary: string;
  region: string;
  departement: string;
  ville: string;
  siren: string;
  etape: string;
  majZoho: string | null;
  etat: string;
  note: number | null;
  obsolete: boolean;
  produit: string;
  montant: string;
  duree: string;
  financeur: string;
  tri: string;
  coutsSpv: string;
  fraisMontage: string;
  montantFinance: string;
  ratioApport: string;
  apportSpv: string;
  apportClient: string;
  collecteClub: string;
  collectePct: string;
  // Moteur SPV (21/12) : part de la marge SPV revenant au club,
  // override PAR AFFAIRE (null = défaut 50, partage 50/50 Lesbats),
  // éditable dans la fiche du tampon (enregistrerPartClub).
  clubMarginPct: number | null;
  description: string;
  postes: PosteScore[] | null;
  incomplete: boolean;
  manquants: string[];
}

function majLabel(d: Date | null | undefined): string | null {
  if (!d) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function toView(a: {
  id: string;
  zohoDealId: string;
  name: string;
  beneficiary: string;
  region: string | null;
  departement: string | null;
  ville: string | null;
  gps: string | null;
  siren: string | null;
  etape: string | null;
  produit: string | null;
  amountCents: number | null;
  durationMonths: number | null;
  coutsSpvCents: number | null;
  fraisMontageCents: number | null;
  montantFinanceCents: number | null;
  ratioApportPct: number | null;
  apportSpvCents: number | null;
  apportClientCents: number | null;
  collecteClubCents: number | null;
  collectePct: number | null;
  clubMarginPct: number | null;
  financeur: string | null;
  triPct: number | null;
  description: string | null;
  status: string;
  analysisObsolete: boolean;
  zohoUpdatedAt: Date | null;
  analyses: { note: number; report: unknown }[];
}): AffaireView {
  const last = a.analyses[0];
  let postes: PosteScore[] | null = null;
  if (last && typeof last.report === "object" && last.report !== null) {
    const r = last.report as { postes?: PosteScore[] };
    if (Array.isArray(r.postes)) postes = r.postes;
  }
  return {
    id: a.id,
    zohoDealId: a.zohoDealId,
    name: a.name,
    beneficiary: a.beneficiary,
    region: a.region ?? "—",
    departement: a.departement ?? "—",
    ville: a.ville ?? "—",
    siren: a.siren ?? "—",
    etape: a.etape ?? "—",
    majZoho: majLabel(a.zohoUpdatedAt),
    etat: a.status,
    note: last ? last.note : null,
    obsolete: a.analysisObsolete,
    produit: a.produit ?? "—",
    montant: euros(a.amountCents),
    duree: months(a.durationMonths),
    financeur: a.financeur ?? "—",
    tri: pct(a.triPct),
    coutsSpv: euros(a.coutsSpvCents),
    fraisMontage: euros(a.fraisMontageCents),
    montantFinance: euros(a.montantFinanceCents),
    ratioApport: pct(a.ratioApportPct),
    apportSpv: euros(a.apportSpvCents),
    apportClient: euros(a.apportClientCents),
    collecteClub: euros(a.collecteClubCents),
    collectePct: pct(a.collectePct),
    clubMarginPct: a.clubMarginPct,
    description: a.description ?? "",
    postes,
    incomplete: !a.siren || !a.region || !a.departement,
    manquants: [
      ...(a.siren ? [] : ["SIREN"]),
      ...(a.region ? [] : ["région"]),
      ...(a.departement ? [] : ["département"]),
    ],
  };
}

const INCLUDE = {
  analyses: { orderBy: { createdAt: "desc" } as const, take: 1 },
};

export async function listAffaires(): Promise<AffaireView[]> {
  const rows = await prisma.affaire.findMany({
    where: { status: { not: "ARCHIVEE" } },
    orderBy: { createdAt: "asc" },
    include: INCLUDE,
  });
  return rows.map(toView);
}

export async function affairesSelection(): Promise<AffaireView[]> {
  const rows = await prisma.affaire.findMany({
    where: { status: { in: ["SELECTIONNEE", "ENVOYEE"] } },
    orderBy: { createdAt: "asc" },
    include: INCLUDE,
  });
  return rows.map(toView);
}

export async function affaireParId(id: string): Promise<AffaireView | null> {
  const row = await prisma.affaire.findUnique({ where: { id }, include: INCLUDE });
  return row ? toView(row) : null;
}

export async function poidsCourants(): Promise<number[]> {
  const cfg = await prisma.criteriaConfig.findFirst();
  if (cfg && Array.isArray(cfg.weights)) return cfg.weights as number[];
  return [4, 3, 2, 2, 2, 2, 2, 3];
}

// Brique A6 — journal d'audit (BOA-8) : dernières actions réelles.
export interface AuditView {
  at: string;
  action: string;
  actor: string;
  detail: string;
}

export async function listAudit(limit = 50): Promise<AuditView[]> {
  const rows = await prisma.auditLog.findMany({
    orderBy: { at: "desc" },
    take: limit,
  });
  return rows.map((r) => ({
    at: majLabel(r.at) ?? "",
    action: r.action,
    actor: r.actor,
    detail:
      r.meta === null || r.meta === undefined
        ? ""
        : JSON.stringify(r.meta).slice(0, 160),
  }));
}

// Brique A3 — dernière synchro du tampon (AuditLog SYNC_TAMPON).
export interface SynchroTampon {
  at: string;
  totales: number | null;
  creees: number | null;
  misesAJour: number | null;
  inchangees: number | null;
  incompletes: number | null;
  erreur: string | null;
}

export async function derniereSynchro(): Promise<SynchroTampon | null> {
  const log = await prisma.auditLog.findFirst({
    where: { action: "SYNC_TAMPON" },
    orderBy: { at: "desc" },
  });
  if (!log) return null;
  const meta = (log.meta ?? {}) as Record<string, unknown>;
  return {
    at: majLabel(log.at) ?? "—",
    totales: typeof meta.totales === "number" ? meta.totales : null,
    creees: typeof meta.creees === "number" ? meta.creees : null,
    misesAJour: typeof meta.misesAJour === "number" ? meta.misesAJour : null,
    inchangees: typeof meta.inchangees === "number" ? meta.inchangees : null,
    incompletes: typeof meta.incompletes === "number" ? meta.incompletes : null,
    erreur: typeof meta.erreur === "string" ? meta.erreur : null,
  };
}

// Brique A4 — dernière due diligence lancée (AuditLog ANALYSE).
export interface AnalyseRecente {
  at: string;
  affaire: string | null;
  note: number | null;
  siren: string | null;
  region: string | null;
  modele: string | null;
  etapes: { zoho: string | null; pappers: string | null; agent: string | null; rapport: string | null };
  erreur: string | null;
  enCours: boolean; // une analyse est en vol (ligne d'audit non close, < 3 min)
  etape: string | null; // étape en cours : zoho / pappers / agent / rapport
}

export async function derniereAnalyse(): Promise<AnalyseRecente | null> {
  const log = await prisma.auditLog.findFirst({
    where: { action: "ANALYSE" },
    orderBy: { at: "desc" },
  });
  if (!log) return null;
  const meta = (log.meta ?? {}) as Record<string, unknown>;
  const txt = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    at: majLabel(log.at) ?? "—",
    affaire: txt(meta.affaire),
    note: typeof meta.note === "number" ? meta.note : null,
    siren: txt(meta.siren),
    region: txt(meta.region),
    modele: txt(meta.modele),
    etapes: {
      zoho: txt(meta.zoho),
      pappers: txt(meta.pappers),
      agent: txt(meta.agent),
      rapport: txt(meta.rapport),
    },
    erreur: txt(meta.erreur),
    enCours: Date.now() - log.at.getTime() < 180_000 && meta.enCours === true,
    etape: txt(meta.etape),
  };
}
