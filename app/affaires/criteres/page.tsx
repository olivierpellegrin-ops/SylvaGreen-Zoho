import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { CRITERES, POIDS } from "@/lib/demo";

// BOA-8 : critères modulables (8 postes pondérés, total 20) + journal d'audit.
export default async function CriteresPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const total = POIDS.reduce((s, p) => s + p, 0);

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Critères &amp; administration <small>poids modulables · audit · archivage</small>
        </h1>
        <div className="grid2">
          <div className="card">
            <h2>8 critères pondérés (total 20, note entière)</h2>
            {CRITERES.map((c, i) => (
              <div className="crit" key={c}>
                <b>{`${i + 1}. ${c}`}</b>
                <span className="pill">{POIDS[i]} pts</span>
                <span className="bar">
                  <i style={{ width: `${(POIDS[i] / 4) * 100}%` }} />
                </span>
                <input type="number" defaultValue={POIDS[i]} min={0} max={6} />
              </div>
            ))}
            <div className="total-row">
              <span>TOTAL</span>
              <span style={{ color: "var(--sg)" }}>{total}</span>
            </div>
            <div className="toolbar">
              <button className="btn solid">Enregistrer les poids</button>
              <button className="btn ghost">Recalculer les notes existantes</button>
            </div>
            <p className="pill">
              Chaque analyse garde un snapshot des poids utilisés (CriteriaConfig) : modifier les
              poids n&apos;altère pas les rapports passés sans recalcul explicite.
            </p>
          </div>
          <div className="card">
            <h2>Journal d&apos;audit</h2>
            <table>
              <thead>
                <tr>
                  <th>Horodatage</th>
                  <th>Action</th>
                  <th>Acteur</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>04/12 18:42</td>
                  <td>Synchro tampon — 3 affaires, 1 MAJ Zoho</td>
                  <td>administrateur</td>
                </tr>
                <tr>
                  <td>04/12 18:20</td>
                  <td>Due diligence BGI — note 16</td>
                  <td>agent-bénéficiaires</td>
                </tr>
                <tr>
                  <td>04/12 17:55</td>
                  <td>Sélection Lesbats</td>
                  <td>administrateur</td>
                </tr>
                <tr>
                  <td>04/12 17:30</td>
                  <td>Badge MAJ Zoho — Lesbats (obsolète)</td>
                  <td>système</td>
                </tr>
                <tr>
                  <td>03/12 16:10</td>
                  <td>Envoi au jeu — Séchoir DUPUY (idempotent)</td>
                  <td>administrateur</td>
                </tr>
                <tr>
                  <td>02/12 09:00</td>
                  <td>Archivage « Fournisseur X — hors budget »</td>
                  <td>administrateur</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
