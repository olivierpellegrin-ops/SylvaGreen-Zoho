"use client";

// Fix 22/12 (retour Olivier : le bandeau « affaire consommée »
// revenait à chaque rafraîchissement) : les bandeaux d'erreur des
// écrans clubs sont pilotés par ?erreur=<code> dans l'URL, et le
// paramètre y RESTAIT tant qu'on ne naviguait pas. Ce composant
// affiche le message une seule fois puis retire le paramètre de
// l'URL sans navigation (history.replaceState) : un rafraîchissement
// ou une action suivante efface le bandeau définitivement. L'effet
// tourne à chaque rendu, donc un NOUVEAU refus (même code d'erreur)
// repose le paramètre puis le retire à nouveau.
import { useEffect } from "react";

export default function BandeauErreurEpemere({
  message,
}: {
  message: string;
}) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("erreur")) {
      url.searchParams.delete("erreur");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  });

  return <div className="clb-erreur">{message}</div>;
}
