// Constantes de référence + dataset de démonstration (seed).
// Écran = lib/data.ts (Prisma) ; ce module ne sert plus directement aux pages.

export const CRITERES = [
  "Solvabilité et santé financière",
  "Éligibilité produit SylvaGreen Capital",
  "Adéquation du montant et du montage",
  "Qualité du dirigeant / gouvernance",
  "Secteur et positionnement marché",
  "Zone géographique et clubs",
  "Garanties et sûretés",
  "Facteurs ESG forêt-bois",
];

export const POIDS: number[] = [4, 3, 2, 2, 2, 2, 2, 3];

export interface PosteScore {
  nom: string;
  score: number;
  max: number;
  argument: string;
}

// Dataset de seed (brique A1) : Lesbats, BGI, Gonnachon.
export const SEED_AFFAIRES = [
  {
    zohoDealId: "96800000000771",
    name: "Scierie Lesbats — écorceur",
    beneficiary: "Lesbats Scieries d'Aquitaine",
    region: "Nouvelle-Aquitaine",
    siren: "985620129",
    etape: "Négociation",
    produit: "Crédit-bail",
    amountCents: 71400000,
    durationMonths: 71,
    triPct: 12,
    description: "Écorceur neuf pour la ligne de trituration, montage 714 k€ HT.",
    status: "SELECTIONNEE" as const,
    analysisObsolete: true,
    note: 18,
    postes: [
      { nom: "1. Solvabilité", score: 4, max: 4, argument: "Comptes publiés, EBITDA sain, scoring Pappers A." },
      { nom: "2. Éligibilité produit", score: 3, max: 3, argument: "Équipement bois-énergie standard crédit-bail." },
      { nom: "3. Montant / montage", score: 2, max: 2, argument: "Montant cohérent avec la capacité d'absorption." },
      { nom: "4. Dirigeant / gouvernance", score: 2, max: 2, argument: "Dirigeant expérimenté, continuité familiale." },
      { nom: "5. Secteur", score: 1, max: 2, argument: "Scierie saine mais marché localement concurrentiel." },
      { nom: "6. Zone & clubs", score: 2, max: 2, argument: "Maillage clubs Nouvelle-Aquitaine favorable." },
      { nom: "7. Garanties", score: 1, max: 2, argument: "Nantissement possible, caution à confirmer." },
      { nom: "8. ESG forêt-bois", score: 3, max: 3, argument: "Valorisation sous-produits, image filière bois." },
    ],
  },
  {
    zohoDealId: "96800000000842",
    name: "Granulats BGI — ligne de conditionnement",
    beneficiary: "BGI Granulats",
    region: "Auvergne-Rhône-Alpes",
    siren: null,
    etape: "Négociation",
    produit: "Crédit-bail",
    amountCents: 48000000,
    durationMonths: 84,
    triPct: 17,
    description: "Ligne de conditionnement des granulats, sortie à 84 mois.",
    status: "SELECTIONNEE" as const,
    analysisObsolete: false,
    note: 16,
    postes: [
      { nom: "1. Solvabilité", score: 3, max: 4, argument: "Bilan solide, BFR à surveiller." },
      { nom: "2. Éligibilité produit", score: 3, max: 3, argument: "Équipement standard éligible." },
      { nom: "3. Montant / montage", score: 2, max: 2, argument: "Montant maîtrisé." },
      { nom: "4. Dirigeant / gouvernance", score: 2, max: 2, argument: "Gouvernance claire." },
      { nom: "5. Secteur", score: 2, max: 2, argument: "Marché des granulats dynamique." },
      { nom: "6. Zone & clubs", score: 1, max: 2, argument: "Maillage clubs à renforcer sur la zone." },
      { nom: "7. Garanties", score: 1, max: 2, argument: "Sûretés partielles." },
      { nom: "8. ESG forêt-bois", score: 2, max: 3, argument: "Impact carbone correct sans plus." },
    ],
  },
  {
    zohoDealId: "96800000000915",
    name: "Scierie Gonnachon — séchoir",
    beneficiary: "Scierie Gonnachon",
    region: "Bourgogne-Franche-Comté",
    siren: null,
    etape: "Qualification",
    produit: "Crédit-bail",
    amountCents: null,
    durationMonths: null,
    triPct: null,
    description: "Séchoir de nouvelle génération, dossier en qualification.",
    status: "NOUVELLE" as const,
    analysisObsolete: false,
    note: null,
    postes: null,
  },
];
