"use client";

import { useEffect, useState } from "react";

// Sélecteur contrôlé de l'écran BOA-4 : il suit la TÊTE de la liste des
// candidats (la prochaine affaire à analyser) à chaque rafraîchissement du
// serveur. Après une analyse terminée, il pointe donc tout seul l'affaire
// suivante : re-cliquer ne relance jamais l'affaire déjà analysée. Un choix
// manuel reste valable tant que la tête ne change pas.

export default function AffaireSelect({
  value,
  options,
}: {
  value: string;
  options: { id: string; label: string }[];
}) {
  const [choix, setChoix] = useState(value);
  useEffect(() => {
    setChoix(value);
  }, [value]);
  return (
    <select
      name="affaireId"
      value={choix}
      onChange={(e) => setChoix(e.target.value)}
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
