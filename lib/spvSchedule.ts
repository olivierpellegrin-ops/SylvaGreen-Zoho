// Échéancier SPV V3 « marge canalisée » — RÉPLIQUE CONFORME du
// générateur du jeu (sylvagreen-club-v3, lib/engine/schedule.ts,
// buildSpvSchedule, moteur v3.16.0). Utilisée par le recalage (brique
// 2, 21/12) pour régénérer l'échéancier STOCKÉ des affaires déjà
// simulées en club : le jeu recalcule son journal de trésorerie
// depuis l'origine à chaque validation de jalon, un changement de
// part club (clubMarginPct), de loyers ou de durée prend donc effet
// au prochain jalon, sans re-simulation manuelle.
// À MAINTENIR EN SYNC avec le moteur du jeu : toute évolution de la
// formule passe des deux côtés (les tests du jeu restent la référence).
export interface SpvEntryRow {
  monthIndex: number;
  phase: "ACOMPTE" | "LOYER" | "VR";
  label: string;
  amountCents: number;
}

// VR BANCAIRE au barème SylvaGreen : 1 % du prêt (même barème que le
// chiffrage CRM, ex. LES-001 VR 1 % côté client et côté banque).
const SPV_VR_BANQUE_PART = 0.01;

export interface SpvScheduleRowsInput {
  // Base de souscription de la copie en club (apport du montage à la
  // simulation) — le recalage ne change JAMAIS la base d'une copie :
  // les souscriptions vivantes font foi.
  targetAmountCents: number;
  loyerClientCents: number | null;
  loyerBanqueCents: number | null;
  vrClientCents: number | null;
  clubMarginPct: number | null;
  pretBancaireCents: number | null;
  durationMonths: number;
}

export function buildSpvScheduleRows(
  input: SpvScheduleRowsInput
): SpvEntryRow[] {
  const {
    targetAmountCents,
    loyerClientCents,
    loyerBanqueCents,
    vrClientCents,
    clubMarginPct,
    pretBancaireCents,
    durationMonths,
  } = input;

  // Gardes (mêmes refus que le moteur du jeu) : sans loyers réels ou
  // sur un calibrage absurde, PAS d'échéancier V3 — l'appelant ne
  // touche alors à rien (repli explicite, jamais de destruction).
  if (
    !Number.isFinite(targetAmountCents) ||
    targetAmountCents <= 0 ||
    !Number.isFinite(durationMonths) ||
    durationMonths < 12 ||
    loyerClientCents === null ||
    loyerBanqueCents === null ||
    loyerClientCents <= 0 ||
    loyerBanqueCents <= 0 ||
    loyerBanqueCents > loyerClientCents
  ) {
    return [];
  }

  // Part du club sur la marge : défaut 50 (partage 50/50 Lesbats),
  // bornée 0-100 comme au moteur.
  const clubPct =
    clubMarginPct !== null && Number.isFinite(clubMarginPct)
      ? Math.min(100, Math.max(0, clubMarginPct))
      : 50;

  // MARGE MENSUELLE NETTE DU CLUB (convention « marge canalisée ») :
  // (loyerClient − loyerBanque) − apport/durée, puis part club.
  const margeNetteClubCents = Math.round(
    ((loyerClientCents - loyerBanqueCents - targetAmountCents / durationMonths) *
      clubPct) /
      100
  );
  // Marge nette négative ou nulle : pas d'échéancier V3.
  if (margeNetteClubCents <= 0) {
    return [];
  }

  const entries: SpvEntryRow[] = [];

  // M0 : souscription de l'apport (acompte UNIQUE du V3).
  entries.push({
    monthIndex: 0,
    phase: "ACOMPTE",
    label: "Apport du montage SPV (souscription)",
    amountCents: targetAmountCents,
  });

  // M1 → M(durée) : marge SPV mensuelle du club, constante.
  for (let month = 1; month <= durationMonths; month++) {
    entries.push({
      monthIndex: month,
      phase: "LOYER",
      label: "Marge SPV (part du club)",
      amountCents: margeNetteClubCents,
    });
  }

  // Closing à M(durée) : restitution de l'APPORT en entier + part club
  // du surplus d'option (VR client − VR banque au barème 1 % du prêt).
  const vrBanqueCents =
    pretBancaireCents !== null && pretBancaireCents > 0
      ? Math.round(pretBancaireCents * SPV_VR_BANQUE_PART)
      : 0;
  const surplusOptionCents =
    vrClientCents !== null && vrClientCents > vrBanqueCents
      ? Math.round(((vrClientCents - vrBanqueCents) * clubPct) / 100)
      : 0;
  entries.push({
    monthIndex: durationMonths,
    phase: "VR",
    label: "Restitution de l'apport + option de cession",
    amountCents: targetAmountCents + surplusOptionCents,
  });

  return entries;
}
