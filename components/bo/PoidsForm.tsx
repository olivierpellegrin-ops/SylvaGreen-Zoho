"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

import { enregistrerPoids } from "@/lib/actions";
import { CRITERES } from "@/lib/demo";

// BOA-8 (brique A6) : formulaire RÉEL des 8 poids. Total FIGÉ à 20 (arbitrage
// Olivier 08/12) : le total vit en direct, le bouton reste désactivé tant que
// le total ne fait pas exactement 20 (ou qu'un champ est vide/invalide) ;
// l'enregistrement passe par l'action serveur enregistrerPoids, qui revalide
// tout côté serveur (0..6, total 20) et journalise AuditLog CRITERES.

function BoutonEnregistrer({ bloque }: { bloque: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={pending ? "btn solid sync-busy" : "btn solid"}
      disabled={pending || bloque}
    >
      {pending ? "Enregistrement…" : "Enregistrer les poids"}
    </button>
  );
}

export default function PoidsForm({ poids }: { poids: number[] }) {
  const [valeurs, setValeurs] = useState<number[]>(poids);
  const total = valeurs.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
  const invalide = total !== 20 || valeurs.some((v) => !Number.isFinite(v));

  return (
    <form action={enregistrerPoids}>
      {CRITERES.map((c, i) => (
        <div className="crit" key={c}>
          <b>{`${i + 1}. ${c}`}</b>
          <span className="pill">{Number.isFinite(valeurs[i]) ? valeurs[i] : "?"} pts</span>
          <span className="bar">
            <i style={{ width: `${(Math.min(valeurs[i] || 0, 4) / 4) * 100}%` }} />
          </span>
          <input
            type="number"
            name={`poids_${i}`}
            min={0}
            max={6}
            value={Number.isFinite(valeurs[i]) ? valeurs[i] : ""}
            onChange={(e) => {
              const brut = e.target.value;
              setValeurs((prev) => {
                const copie = [...prev];
                copie[i] = brut === "" ? NaN : Number(brut);
                return copie;
              });
            }}
          />
        </div>
      ))}
      <div className="total-row">
        <span>TOTAL</span>
        <span style={{ color: total === 20 ? "var(--sg)" : undefined }}>
          <span className={total === 20 ? undefined : "badge b-bad"}>{total}</span>
        </span>
      </div>
      <div className="toolbar">
        <BoutonEnregistrer bloque={invalide} />
        <span className="pill">
          {total === 20
            ? "Total conforme : note entière /20"
            : `Total à ajuster : ${total} au lieu de 20`}
        </span>
      </div>
    </form>
  );
}
