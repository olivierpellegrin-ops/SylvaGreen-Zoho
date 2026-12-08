import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import DiligenceButton from "@/components/bo/DiligenceButton";
import AutoRefresh from "@/components/bo/AutoRefresh";
import { CRITERES } from "@/lib/diligence";
import { derniereAnalyse, listAffaires } from "@/lib/data";
import { lancerDiligence } from "@/lib/actions";

// BOA-4 : lancement due diligence (agent-bénéficiaires + Pappers).
export default async function DueDiligencePage() {
  const session = await auth();
  if (!session) redirect("/login");

  const affaires = await listAffaires();
  const analyse = await derniereAnalyse();

  // Analysables : NOUVELLE d'abord, puis ANALYSEE (obsolète en priorité),
  // puis ANALYSEE saines. Une SELECTIONNEE obsolète reste relançable.
  // Jamais ENVOYEE ni ARCHIVEE.
  const candidates = affaires
    .filter((a) => a.etat === "NOUVELLE" || a.etat === "ANALYSEE" || (a.etat === "SELECTIONNEE" && a.obsolete))
    .sort((a, b) => {
      const rang = (x: typeof a) => (x.etat === "NOUVELLE" ? 0 : x.obsolete ? 1 : 2);
      return rang(a) - rang(b);
    });
  const aucune = candidates.length === 0;

  const badge = (v: string | null, echec: boolean) => {
    if (v === "ok" || v?.startsWith("ok")) return <span className="badge b-ok">Fait</span>;
    if (echec || v === "erreur") return <span className="badge b-bad">Erreur</span>;
    return <span className="badge b-neutral">En attente</span>;
  };
  const etapes = analyse?.etapes ?? { zoho: null, pappers: null, agent: null, rapport: null };
  const echec = Boolean(analyse?.erreur);
  const enCours = Boolean(analyse?.enCours);
  const ETAPES_VOL: Record<string, string> = {
    zoho: "lecture Zoho",
    pappers: "finances Pappers",
    agent: "scoring agent",
    rapport: "rédaction du rapport",
  };
  const faites =
    (etapes.zoho?.startsWith("ok") ? 1 : 0) +
    (etapes.pappers?.startsWith("ok") ? 1 : 0) +
    (etapes.agent === "ok" ? 1 : 0) +
    (etapes.rapport === "ok" ? 1 : 0);
  const largeur = echec ? `${Math.max(faites, 1) * 25}%` : `${faites * 25}%`;

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <AutoRefresh actif={enCours} />
        <h1>
          Due diligence IA{" "}
          <small>agent-bénéficiaires + Pappers — 8 postes pondérés, note entière /20</small>
        </h1>
        <div className="card">
          <form action={lancerDiligence} className="toolbar">
            <select name="affaireId" defaultValue={candidates[0]?.id ?? ""} style={{ maxWidth: 360 }}>
              {aucune && <option value="">Aucune affaire à analyser</option>}
              {candidates.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.etat === "NOUVELLE" ? "🆕 " : a.obsolete ? "↻ obsolète — " : "↻ "}
                  {a.name} — {a.beneficiary}
                </option>
              ))}
            </select>
            <DiligenceButton disabled={aucune || enCours} />
            <span className="pill">Agent : agent-bénéficiaires · Sources : Zoho + Pappers /entreprise</span>
          </form>
          <div className="toolbar" style={{ marginTop: 10 }}>
            <span className="pill">
              {analyse
                ? enCours
                  ? `⟳ Analyse en cours — ${analyse.affaire} — étape : ${ETAPES_VOL[analyse.etape ?? ""] ?? "…"} — démarrée à ${analyse.at}`
                  : echec
                    ? `Dernière analyse : ${analyse.at} — ${analyse.affaire} — ÉCHEC : ${analyse.erreur}`
                    : `Dernière analyse : ${analyse.at} — ${analyse.affaire} — note ${analyse.note}/20 · SIREN ${analyse.siren} · ${analyse.region} · modèle ${analyse.modele}`
                : "Aucune analyse lancée pour l'instant"}
            </span>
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
                <td>{badge(etapes.zoho, echec)}</td>
              </tr>
              <tr>
                <td>Finances Pappers (3 exercices + scoring)</td>
                <td>{badge(etapes.pappers, echec)}</td>
              </tr>
              <tr>
                <td>Scoring des {CRITERES.length} postes par l&apos;agent</td>
                <td>{badge(etapes.agent, echec)}</td>
              </tr>
              <tr>
                <td>Rédaction du rapport et note entière</td>
                <td>{badge(etapes.rapport, echec)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="demo-note">
          Une affaire analysée passe R-STAT-1 → R-STAT-2 (NOUVELLE → ANALYSÉE). Toute MAJ Zoho
          repasse l&apos;analyse en obsolète et permet une relance. L&apos;agent-bénéficiaires ne
          doit JAMAIS évaluer le profil investisseur (rôle de l&apos;agent investisseurs).
        </div>
      </div>
    </>
  );
}
