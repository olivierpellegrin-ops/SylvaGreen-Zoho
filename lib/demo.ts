// Données de démonstration brique A1-squelette (Lesbats, BGI, Gonnachon).
// Les vraies données Zoho arrivent avec les briques A2/A3 : ce module sera
// remplacé par les requêtes Prisma, les écrans ne changeront pas.

export type Etat = "NOUVELLE" | "ANALYSEE" | "SELECTIONNEE" | "ENVOYEE" | "ARCHIVEE";

export interface PosteScore {
  nom: string;
  score: number;
  max: number;
  argument: string;
}

export interface AffaireDemo {
  id: string;
  zohoDealId: string;
  name: string;
  beneficiary: string;
  region: string;
  siren: string;
  etape: string;
  majZoho: string | null;
  etat: Etat;
  note: number | null;
  obsolete: boolean;
  produit: string;
  montant: string;
  duree: string;
  tri: string;
  description: string;
  postes: PosteScore[] | null;
}

const CRITERES = [
  "Solvabilité et santé financière",
  "Éligibilité produit SylvaGreen Capital",
  "Adéquation du montant et du montage",
  "Qualité du dirigeant / gouvernance",
  "Secteur et positionnement marché",
  "Zone géographique et clubs",
  "Garanties et sûretés",
  "Facteurs ESG forêt-bois",
];

export const POIDS = [4, 3, 2, 2, 2, 2, 2, 3];

export const affaires: AffaireDemo[] = [
  {
    id: "lesbats",
    zohoDealId: "9680…771",
    name: "Scierie Lesbats — écorceur",
    beneficiary: "Lesbats Scieries d'Aquitaine",
    region: "Nouvelle-Aquitaine",
    siren: "985 620 129",
    etape: "Négociation",
    majZoho: "04/12 17:30",
    etat: "ANALYSEE",
    note: 18,
    obsolete: true,
    produit: "Crédit-bail",
    montant: "714 000 €",
    duree: "71 mois",
    tri: "12 %",
    description: "Écorceur neuf pour la ligne de trituration, montage 714 k€ HT.",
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
    id: "bgi",
    zohoDealId: "9680…842",
    name: "Granulats BGI — ligne de conditionnement",
    beneficiary: "BGI Granulats",
    region: "Auvergne-Rhône-Alpes",
    siren: "…",
    etape: "Négociation",
    majZoho: "04/12 09:10",
    etat: "ANALYSEE",
    note: 16,
    obsolete: false,
    produit: "Crédit-bail",
    montant: "480 000 €",
    duree: "84 mois",
    tri: "17 %",
    description: "Ligne de conditionnement des granulats, sortie à 84 mois.",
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
    id: "gonnachon",
    zohoDealId: "9680…915",
    name: "Scierie Gonnachon — séchoir",
    beneficiary: "Scierie Gonnachon",
    region: "Bourgogne-Franche-Comté",
    siren: "…",
    etape: "Qualification",
    majZoho: "04/12 11:05",
    etat: "NOUVELLE",
    note: null,
    obsolete: false,
    produit: "Crédit-bail",
    montant: "—",
    duree: "—",
    tri: "—",
    description: "Séchoir de nouvelle génération, dossier en qualification.",
    postes: null,
  },
];

export { CRITERES };

export function parEtat(etats: Etat[]): AffaireDemo[] {
  return affaires.filter((a) => etats.includes(a.etat));
}

export function parId(id: string): AffaireDemo | undefined {
  return affaires.find((a) => a.id === id);
}
