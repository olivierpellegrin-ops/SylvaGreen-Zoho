"use client";

import { useFormStatus } from "react-dom";

import { synchroniserTampon } from "@/lib/actions";

// Bouton « Synchroniser » avec état d'attente (demande Olivier 08/12) :
// pendant l'appel serveur (OAuth Zoho + pagination + écritures, plusieurs
// secondes), le bouton passe en ORANGE CLIGNOTANT et se verrouille ; dès que
// le résultat arrive, l'action serveur rafraîchit la page et il repasse au
// vert. Tant que ça clignote, on sait qu'il faut attendre.

function BoutonSync({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={pending ? "btn solid sync-busy" : "btn solid"}
      disabled={pending}
    >
      {pending ? "⟳ Synchronisation en cours…" : label}
    </button>
  );
}

export default function SyncButton({ label = "↻ Synchroniser" }: { label?: string }) {
  return (
    <form action={synchroniserTampon}>
      <BoutonSync label={label} />
    </form>
  );
}
