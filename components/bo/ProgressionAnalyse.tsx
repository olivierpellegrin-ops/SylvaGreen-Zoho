"use client";

// Panneau d'affichage de la progression de la due diligence (écran BOA-4).
// Composant de PRÉSENTATION pur : le parent (DiligencePanel) décide de la
// vue à montrer — la ligne en vol sondée côté client pendant une analyse
// (reset immédiat au clic, puis /api/analyse-en-cours toutes les 2 s), ou
// la dernière analyse rendue par le serveur (hors vol). Plus AUCUNE
// dépendance à l'état « pending » d'un <form> : le lancement passe par la
// route API /api/lancer-analyse, la page n'est jamais gelée.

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

// Reset au clic : pastille « analyse en cours », badges « En attente »,
// barre à 0 qui pulse. L'affaire est posée par le parent dès le clic.
export const ZERO: AnalyseVue = {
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

const ETAPES_VOL: Record<string, string> = {
  zoho: "lecture Zoho",
  pappers: "finances Pappers",
  agent: "scoring agent",
  rapport: "rédaction du rapport",
};

export default function ProgressionAnalyse({
  vue,
  libelleAgent,
}: {
  vue: AnalyseVue | null;
  libelleAgent: string;
}) {
  const echec = Boolean(vue?.erreur);
  const etapes = vue?.etapes ?? { zoho: null, pappers: null, agent: null, rapport: null };
  const faites =
    (etapes.zoho?.startsWith("ok") ? 1 : 0) +
    (etapes.pappers?.startsWith("ok") ? 1 : 0) +
    (etapes.agent === "ok" ? 1 : 0) +
    (etapes.rapport === "ok" ? 1 : 0);
  const largeur = echec ? `${Math.max(faites, 1) * 25}%` : `${faites * 25}%`;
  const enCours = Boolean(vue?.enCours);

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
