import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { listAffaires } from "@/lib/data";

// BOA-4 : lancement due diligence (agent-bénéficiaires + Pappers).
export default async function DueDiligencePage() {
  const session = await auth();
  if (!session) redirect("/login");

  const affaires = await listAffaires();
  const cible = affaires.find((a) => a.note === null);

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Due diligence IA{" "}
          <small>agent-bénéficiaires + Pappers — 8 postes pondérés, note entière /20</small>
        </h1>
        <div className="card">
          <div className="toolbar">
            <button className="btn solid">
              ▶ Lancer l&apos;analyse — {cible?.name ?? "aucune affaire nouvelle"}
            </button>
            <span className="pill">Agent : agent-bénéficiaires · Sources : Zoho + Pappers /entreprise</span>
          </div>
          <h2 style={{ marginTop: 8 }}>Progression</h2>
          <div className="bar" style={{ height: 14, marginBottom: 10 }}>
            <i style={{ width: "62%" }} />
          </div>
          <table>
            <tbody>
              <tr>
                <td>Lecture Deal Zoho + compte bénéficiaire</td>
                <td>
                  <span className="badge b-ok">Fait</span>
                </td>
              </tr>
              <tr>
                <td>Finances Pappers (3 exercices)</td>
                <td>
                  <span className="badge b-ok">Fait</span>
                </td>
              </tr>
              <tr>
                <td>Scoring des 8 postes par l&apos;agent</td>
                <td>
                  <span className="badge b-mid">En cours…</span>
                </td>
              </tr>
              <tr>
                <td>Rédaction du rapport et note entière</td>
                <td>
                  <span className="badge b-neutral">En attente</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="demo-note">
          Une affaire analysée passe R-STAT-1 → R-STAT-2 (NOUVELLE → ANALYSÉE). Toute MAJ Zoho
          repasse l&apos;analyse en obsolète et permet une relance. L&apos;agent-bénéficiaires ne
          JAMAIS évaluer le profil investisseur (rôle de l&apos;agent investisseurs).
        </div>
      </div>
    </>
  );
}
