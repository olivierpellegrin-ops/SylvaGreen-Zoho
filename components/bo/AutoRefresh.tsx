"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Rafraîchit la page tant qu'une analyse est en vol (audit ANALYSE non
// close) : la progression Zoho → Pappers → agent → rapport apparaît en
// direct sur l'écran BOA-4. S'arrête toute seule dès que la ligne d'audit
// est close (l'action serveur rafraîchit aussi la page à la fin).

export default function AutoRefresh({
  actif,
  intervalMs = 3000,
}: {
  actif: boolean;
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
