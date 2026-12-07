// API Pappers — brique A4 : dossier du bénéficiaire pour la due diligence.
// Recettes du topic zoho-crm-prospection : auth par api_token= (JAMAIS api_key,
// sinon 401) ; /entreprise est le SEUL endpoint avec le tableau finances
// (vraies clés : chiffre_affaires, resultat, excedent_brut_exploitation,
// date_de_cloture_exercice) ; scoring non financier = ~30 crédits, fiche seule
// = 1 crédit ; 402/403/429 = crédits/erreur API, à DISTINGUER de la vraie
// non-publication des comptes (leçon du 17/11).

const PAPPERS_API = "https://api.pappers.fr/v2";

export interface FinanceExercice {
  annee: number | null;
  ca: number | null;
  resultatNet: number | null;
  ebitda: number | null;
  cloture: string | null;
}

export interface DirigeantPappers {
  nom: string;
  qualite: string | null;
  age: number | null;
}

export interface ScoringPappers {
  note: string | null;
  score: number | null;
  probabiliteDefaillance1an: number | null;
  risque: string | null;
  dateCalcul: string | null;
}

export interface DossierPappers {
  denomination: string | null;
  siren: string;
  etat: string | null; // Actif, Cessée…
  formeJuridique: string | null;
  dateCreation: string | null;
  region: string | null; // région du siège (repli si Billing_State absent)
  dirigeants: DirigeantPappers[];
  finances: FinanceExercice[]; // 3 exercices les plus récents
  proceduresCollectives: number; // 0 = aucune
  scoring: ScoringPappers | null;
  scoringStatut: "ok" | "indisponible"; // indisponible = crédits Pappers
}

export function pappersConfigured(): boolean {
  return Boolean(process.env.PAPPERS_API_KEY);
}

function etatDe(statut: unknown): string | null {
  if (typeof statut === "string" && statut) return statut;
  if (statut && typeof statut === "object") {
    const o = statut as Record<string, unknown>;
    const etat = o.etat ?? o.state;
    if (typeof etat === "string") return etat;
  }
  return null;
}

function formeDe(v: unknown): string | null {
  if (typeof v === "string") return v || null;
  if (v && typeof v === "object") {
    const libelle = (v as Record<string, unknown>).libelle;
    if (typeof libelle === "string") return libelle;
  }
  return null;
}

function ageDe(dateNaissance: unknown): number | null {
  if (typeof dateNaissance !== "string" || !/^\d{4}/.test(dateNaissance)) return null;
  const naissance = new Date(dateNaissance);
  if (Number.isNaN(naissance.getTime())) return null;
  const diff = Date.now() - naissance.getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

function versFinance(f: Record<string, unknown>): FinanceExercice {
  const cloture =
    typeof f.date_de_cloture_exercice === "string" ? f.date_de_cloture_exercice : null;
  return {
    annee: cloture ? Number(cloture.slice(0, 4)) || null : null,
    ca: typeof f.chiffre_affaires === "number" ? f.chiffre_affaires : null,
    resultatNet: typeof f.resultat === "number" ? f.resultat : null,
    ebitda:
      typeof f.excedent_brut_exploitation === "number" ? f.excedent_brut_exploitation : null,
    cloture,
  };
}

/** Déduplique par exercice (Pappers renvoie parfois 2 lignes/an) puis garde 3. */
function troisDernieresFinances(brut: unknown): FinanceExercice[] {
  if (!Array.isArray(brut)) return [];
  const vues = versFinancesUniques(brut);
  vues.sort((a, b) => (b.annee ?? 0) - (a.annee ?? 0));
  return vues.slice(0, 3);
}

function versFinancesUniques(brut: Record<string, unknown>[]): FinanceExercice[] {
  const parAnnee = new Map<number, FinanceExercice>();
  for (const f of brut) {
    const vue = versFinance(f);
    const cle = vue.annee ?? -1;
    const existante = parAnnee.get(cle);
    // on garde la ligne la plus complète (avec date de clôture)
    if (!existante || (vue.cloture && !existante.cloture)) parAnnee.set(cle, vue);
  }
  return [...parAnnee.values()];
}

/**
 * Fiche bénéficiaire pour la due diligence : /entreprise + scoring non
 * financier. Si le scoring est refusé (402/403/429 = crédits), on RETOMBE sur
 * la fiche seule : l'analyse peut continuer, le poste solvabilité le dira.
 */
export async function ficheDiligence(siren: string): Promise<DossierPappers> {
  const key = process.env.PAPPERS_API_KEY ?? "";
  if (!key) {
    throw new Error(
      "PAPPERS_API_KEY absente du .env : renseigner la clé du dashboard pappers.fr."
    );
  }
  const base = `${PAPPERS_API}/entreprise?api_token=${encodeURIComponent(
    key
  )}&siren=${encodeURIComponent(siren)}`;
  let res = await fetch(`${base}&champs_supplementaires=scoring_non_financier`, {
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  let scoringStatut: "ok" | "indisponible" = "ok";
  if (res.status === 402 || res.status === 403 || res.status === 429) {
    res = await fetch(base, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    scoringStatut = "indisponible";
  }
  if (res.status === 404) {
    throw new Error(
      `Pappers : société ${siren} introuvable — vérifier le SIREN du compte Zoho.`
    );
  }
  if (!res.ok) {
    throw new Error(`Pappers : fiche refusée (HTTP ${res.status}).`);
  }
  const b = (await res.json()) as Record<string, unknown>;

  const siege = (b.siege ?? null) as Record<string, unknown> | null;
  const regionSiege =
    siege && typeof siege.region === "string" && siege.region ? siege.region : null;

  const dirigeantsBrut = Array.isArray(b.dirigeants) ? b.dirigeants : [];
  const dirigeants: DirigeantPappers[] = dirigeantsBrut
    .map((d) => {
      const r = d as Record<string, unknown>;
      return {
        nom: typeof r.nom === "string" ? r.nom : typeof r.nom_usage === "string" ? r.nom_usage : "—",
        qualite: typeof r.qualite === "string" ? r.qualite : null,
        age: ageDe(r.date_de_naissance),
      };
    })
    .slice(0, 5);

  const procedures = Array.isArray(b.procedures_collectives)
    ? b.procedures_collectives.length
    : 0;

  let scoring: ScoringPappers | null = null;
  const sc = b.scoring_non_financier;
  if (sc && typeof sc === "object") {
    const r = sc as Record<string, unknown>;
    scoring = {
      note: typeof r.note === "string" ? r.note : null,
      score: typeof r.score === "number" ? r.score : null,
      probabiliteDefaillance1an:
        typeof r.probabilite_defaillance_1_an === "number"
          ? r.probabilite_defaillance_1_an
          : null,
      risque: typeof r.risque === "string" ? r.risque : null,
      dateCalcul: typeof r.date_calcul === "string" ? r.date_calcul : null,
    };
  }

  return {
    denomination: typeof b.denomination === "string" ? b.denomination : null,
    siren,
    etat: etatDe(b.statut),
    formeJuridique: formeDe(b.forme_juridique),
    dateCreation: typeof b.date_creation === "string" ? b.date_creation : null,
    region: regionSiege,
    dirigeants,
    finances: troisDernieresFinances(b.finances),
    proceduresCollectives: procedures,
    scoring: scoringStatut === "ok" ? scoring : null,
    scoringStatut,
  };
}
