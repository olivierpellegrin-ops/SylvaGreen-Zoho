// Horizon des clubs investisseurs : liste FIGÉE d'années 2026 → 2036.
//
// Arbitrage d'Olivier (23/12/2026) : plutôt qu'une liste dynamique, la
// carte CLB-1 et les formulaires clubs posèdent une liste d'années
// FIGÉE — chaque année du sélecteur montre tous les clubs dont
// l'année visée est inférieure ou égale à l'année choisie. La carte
// conserve ainsi l'historique : les clubs visés 2027 restent visibles
// en 2028, 2029, etc., ce qui montre d'année en année la progression
// du déploiement des clubs (argument marketing : gestion du fonds
// d'investissement propre).
//
// AUCUNE migration Prisma, aucun changement de schéma : `horizonAnnee`
// est déjà un Int côté jeu. Étendre la liste = ajouter une constante
// ici, les gardes serveur suivent HORIZON_MIN / HORIZON_MAX.

export const HORIZON_MIN = 2026;
export const HORIZON_MAX = 2036;

export const HORIZONS: number[] = Array.from(
  { length: HORIZON_MAX - HORIZON_MIN + 1 },
  (_, i) => HORIZON_MIN + i,
);

/** Ramène une année quelconque dans la fourchette [HORIZON_MIN, HORIZON_MAX]. */
export function borneHorizon(annee: number): number {
  return Math.min(Math.max(annee, HORIZON_MIN), HORIZON_MAX);
}
