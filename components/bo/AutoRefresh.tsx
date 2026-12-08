"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";

// À placer DANS le <form> de l'écran BOA-4 : tant que l'action serveur est
// en vol (pending, vrai DÈS le clic, sans attendre un rendu serveur) ou
// qu'une analyse est signalée en vol par le serveur (actif : couvre un
// rechargement de la page pendant une analyse), la page se rafraîchit
// toutes les 3 s — la progression Zoho → Pappers → agent → rapport
// apparaît en direct. S'arrête seule dès que le vol est terminé (l'action
// serveur rafraîchit aussi la page à la fin).

export default function AutoRefresh({
  actif = false,
  intervalMs = 3000,
}: {
  actif?: boolean;
  intervalMs?: number;
}) {
  const { pending } = useFormStatus();
  const router = useRouter();
  const vol = pending || actif;
  useEffect(() => {
    if (!vol) return;
    const timer = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(timer);
  }, [vol, intervalMs, router]);
  return null;
}
