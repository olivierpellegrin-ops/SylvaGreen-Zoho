"use client";

import { useActionState } from "react";

import { consignerRelance, type EtatRelance } from "./actions";

// Bouton de relance d'espace joueur (retour Olivier 12/12) : VERT au
// repos, ORANGE pendant la relance (inertie réseau anticipée : le
// bouton se disabled, l'écran reste utilisable), VERT quand la
// relance est consignée. Le message de retour — succès détaillé ou
// erreur adéquate (session, email, tampon, espace, journal) —
// s'affiche à droite du bouton. useActionState : chaque formulaire
// de ligne porte SON état, une relance n'en bloque aucune autre.

const ETAT_INITIAL: EtatRelance = { ok: true, message: "" };

export default function RelanceForm({ email }: { email: string }) {
  const [etat, submit, pending] = useActionState(consignerRelance, ETAT_INITIAL);
  const fait = !pending && etat.ok && etat.message !== "";

  return (
    <form action={submit} className="adm-relance">
      <input type="hidden" name="email" value={email} />
      <button
        className={"btn " + (pending ? "gold" : "solid")}
        type="submit"
        disabled={pending}
      >
        {pending ? "Relance en cours…" : fait ? "✓ Consignée" : "▶ Relancer"}
      </button>
      {etat.message ? (
        <span className={"adm-msg " + (etat.ok ? "ok" : "ko")}>
          {etat.message}
        </span>
      ) : null}
    </form>
  );
}
