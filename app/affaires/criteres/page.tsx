import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { poidsCourants } from "@/lib/data";
import { CRITERES } from "@/lib/demo";

// BOA-8 : critères modulables (8 postes pondérés, total 20) + journal d'audit.
export default async function CriteresPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const poids = await poidsCourants();
  const total = poids.reduce((s, p) => s + p, 0);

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
                <span className="pill">{poids[i]} pts</span>
                <span className="bar">
                  <i style={{ width: `${(poids[i] / 4) * 100}%` }} />
                </span>
                <input type="number" defaultValue={poids[i]} min={0} max={6} />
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
                  <td colSpan={3} className="pill">
                    Les entrées d&apos;audit s&apos;inscriront ici à mesure des actions réelles
                    (synchro, analyse, sélection, envoi).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
