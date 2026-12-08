"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

// Panneau de progression de la due diligence (écran BOA-4).
// - AU CLIC (pending passe à vrai) : reset IMMÉDIAT côté client — pastille
//   « analyse en cours », badges tous « En attente », barre à 0 qui pulse.
//   Rien à attendre du serveur : le clic EST l'événement de reset.
// - PENDANT LE VOL : sonde fetch() toutes les 2 s vers /api/analyse-en-cours
//   (la ligne d'audit ANALYSE est mise à jour étape par étape côté serveur) :
//   badges « Fait » et barre avancent en direct, SANS router.refresh (qui
//   reste en file tant que l'action serveur est en vol).
// - HORS VOL : rendu des données serveur (dernière analyse terminée).

export interface AnalyseVue {
  at: string;
  affaire: string | null;
  note: number | null;
  siren: string | null;
  region: string | null;
  modele: string | null;
  etapes: { zoho: string | null; pappers: string | null; agent: string | null; rapport: string | null };
  erreur: string | null;
  enCours: boolean;
  etape: string | null;
}

const ETAPES_VOL: Record<string, string> = {
  zoho: "lecture Zoho",
  pappers: "finances Pappers",
  agent: "scoring agent",
  rapport: "rédaction du rapport",
};

const ZERO: AnalyseVue = {
  at: "",
  affaire: null,
  note: null,
  siren: null,
  region: null,
  modele: null,
  etapes: { zoho: null, pappers: null, agent: null, rapport: null },
  erreur: null,
  enCours: true,
  etape: "zoho",
};

export default function ProgressionAnalyse({
  analyse,
  libelleAgent,
}: {
  analyse: AnalyseVue | null;
  libelleAgent: string;
}) {
  const { pending } = useFormStatus();
  const [live, setLive] = useState<AnalyseVue | null>(null);

  useEffect(() => {
    if (!pending) return;
    // Reset immédiat au clic, puis sondage direct de la ligne d'audit.
    setLive(ZERO);
    let actif = true;
    const sonde = async () => {
      try {
        const r = await fetch("/api/analyse-en-cours", { cache: "no-store" });
        if (!r.ok || !actif) return;
        const d = (await r.json()) as AnalyseVue;
        // On n'écrase le reset QUE par une ligne réellement en vol.
        if (actif && d && d.enCours) setLive(d);
      } catch {
        /* sonde tolérante : on réessaie au tick suivant */
      }
    };
    sonde();
    const timer = setInterval(sonde, 2000);
    return () => {
      actif = false;
      clearInterval(timer);
    };
  }, [pending]);

  const enVol = pending && live !== null;
  const vue: AnalyseVue | null = enVol ? live : analyse;
  const echec = Boolean(vue?.erreur);
  const etapes = vue?.etapes ?? { zoho: null, pappers: null, agent: null, rapport: null };
  const faites =
    (etapes.zoho?.startsWith("ok") ? 1 : 0) +
    (etapes.pappers?.startsWith("ok") ? 1 : 0) +
    (etapes.agent === "ok" ? 1 : 0) +
    (etapes.rapport === "ok" ? 1 : 0);
  const largeur = echec ? `${Math.max(faites, 1) * 25}%` : `${faites * 25}%`;
  const enCours = Boolean(vue?.enCours) || enVol;

  const badge = (v: string | null) => {
    if (v === "ok" || v?.startsWith("ok")) return <span className="badge b-ok">Fait</span>;
    if (echec || v === "erreur") return <span className="badge b-bad">Erreur</span>;
    return <span className="badge b-neutral">En attente</span>;
  };

  const pastille = vue
    ? enCours
      ? `⟳ Analyse en cours${vue.affaire ? ` — ${vue.affaire}` : ""} — étape : ${ETAPES_VOL[vue.etape ?? ""] ?? "…"}${vue.at ? ` — démarrée à ${vue.at}` : ""}`
      : echec
        ? `Dernière analyse : ${vue.at} — ${vue.affaire} — ÉCHEC : ${vue.erreur}`
        : `Dernière analyse : ${vue.at} — ${vue.affaire} — note ${vue.note}/20 · SIREN ${vue.siren} · ${vue.region} · modèle ${vue.modele}`
    : "Aucune analyse lancée pour l'instant";

  return (
    <>
      <div className="toolbar" style={{ marginTop: 10 }}>
        <span className="pill">{pastille}</span>
      </div>
      <h2 style={{ marginTop: 8 }}>Progression</h2>
      <div className="bar" style={{ height: 14, marginBottom: 10 }}>
        <i
          style={{
            width: largeur,
            ...(enCours ? { animation: "sync-blink 1.1s infinite" } : {}),
          }}
        />
      </div>
      <table>
        <thead>
          <tr>
            <th>Étape</th>
            <th>Statut</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Lecture Deal Zoho + compte bénéficiaire (SIREN, région)</td>
            <td>{badge(etapes.zoho)}</td>
          </tr>
          <tr>
            <td>Finances Pappers (3 exercices + scoring)</td>
            <td>{badge(etapes.pappers)}</td>
          </tr>
          <tr>
            <td>{libelleAgent}</td>
            <td>{badge(etapes.agent)}</td>
          </tr>
          <tr>
            <td>Rédaction du rapport et note entière</td>
            <td>{badge(etapes.rapport)}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}
