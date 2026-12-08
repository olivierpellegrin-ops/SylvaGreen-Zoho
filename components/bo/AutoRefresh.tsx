"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Écran BOA-4, cas « page rechargée pendant un vol » : quand une analyse
// tourne déjà au chargement de la page (actif, lu dans l'audit), la page se
// rafraîchit toutes les 3 s jusqu'à la fin du vol. Pendant un vol déclenché
// par un CLIC, ce composant ne fait rien : c'est ProgressionAnalyse qui
// affiche la progression en direct (reset immédiat + sonde fetch), car un
// router.refresh() émis pendant une action serveur en vol reste en file
// jusqu'à la fin de l'action.

export default function AutoRefresh({
  actif = false,
  intervalMs = 3000,
}: {
  actif?: boolean;
  intervalMs?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!actif) return;
    const timer = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(timer);
  }, [actif, intervalMs, router]);
  return null;
}
