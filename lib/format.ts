// Formatage fr-FR des montants (centimes) et pourcentages.
export function euros(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(cents / 100) + " €";
}

export function months(m: number | null | undefined): string {
  return m === null || m === undefined ? "—" : `${m} mois`;
}

export function pct(p: number | null | undefined): string {
  return p === null || p === undefined ? "—" : `${p} %`;
}
