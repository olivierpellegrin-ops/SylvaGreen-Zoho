"use client";

import { useFormStatus } from "react-dom";

// Bouton « Lancer l'analyse » avec état d'attente (même pattern que SyncButton) :
// pendant la due diligence (Zoho + Pappers + agent Mistral, plusieurs dizaines
// de secondes), le bouton passe en orange clignotant et se verrouille ; l'action
// serveur rafraîchit la page dès que le rapport est stocké.

export default function DiligenceButton({ disabled = false }: { disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={pending ? "btn solid sync-busy" : "btn solid"}
      disabled={pending || disabled}
    >
      {pending ? "⟳ Analyse en cours…" : "▶ Lancer l'analyse"}
    </button>
  );
}
