"use client";

// Sélecteur contrôlé de l'écran BOA-4 : l'état vit dans le parent
// (DiligencePanel), qui suit la TÊTE de la liste des candidats à chaque
// rafraîchissement du serveur. Après une analyse terminée, le sélecteur
// pointe donc tout seul l'affaire suivante : re-cliquer ne relance jamais
// l'affaire déjà analysée. Un choix manuel reste valable tant que la tête
// ne bouge pas.

export default function AffaireSelect({
  value,
  options,
  onChange,
  disabled = false,
}: {
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      name="affaireId"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      style={{ maxWidth: 360 }}
    >
      {options.length === 0 && <option value="">Aucune affaire à analyser</option>}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
