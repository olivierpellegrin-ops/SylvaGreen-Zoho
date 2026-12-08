// Bouton « Lancer l'analyse » avec état d'attente : pendant la due
// diligence (Zoho + Pappers + agent Mistral, plusieurs dizaines de
// secondes), le bouton passe en orange clignotant et se verrouille.
// L'état « en cours » vient du parent (DiligencePanel) : le lancement ne
// passe plus par un <form action>, plus de useFormStatus.

export default function DiligenceButton({
  pending = false,
  disabled = false,
  onClick,
}: {
  pending?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={pending ? "btn solid sync-busy" : "btn solid"}
      disabled={pending || disabled}
      onClick={onClick}
    >
      {pending ? "⟳ Analyse en cours…" : "▶ Lancer l'analyse"}
    </button>
  );
}
