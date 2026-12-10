import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import AffairesMetrics from "@/components/bo/AffairesMetrics";
import AffairesTabs from "@/components/bo/AffairesTabs";
import BoHeader from "@/components/bo/BoHeader";
import PoidsForm from "@/components/bo/PoidsForm";
import { listAudit, poidsCourants } from "@/lib/data";

// BOA-8 (brique A6) : critères modulables (8 postes pondérés, total FIGÉ à 20,
// arbitrage Olivier 08/12) + journal d'audit RÉEL (50 dernières actions).
// L'archivage motivé vit dans la fiche affaire (pop-up du tampon).
export default async function CriteresPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const poids = await poidsCourants();
  const audits = await listAudit(50);

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <AffairesMetrics />
        <AffairesTabs actif="criteres" />
        <h1>
          Critères &amp; administration{" "}
          <small>poids modulables · audit · archivage</small>
        </h1>
        <div className="grid2">
          <div className="card">
            <h2>8 critères pondérés (total 20, note entière)</h2>
            <PoidsForm poids={poids} />
            <p className="pill">
              Chaque analyse garde un snapshot des poids utilisés (criteriaSet) :
              modifier les poids n&apos;altère JAMAIS les rapports passés (pas de
              recalcul automatique, arbitrage Olivier 08/12). La prochaine analyse
              utilise les nouveaux poids.
            </p>
          </div>
          <div className="card">
            <h2>Journal d&apos;audit (50 dernières actions)</h2>
            <table>
              <thead>
                <tr>
                  <th>Horodatage</th>
                  <th>Action</th>
                  <th>Acteur</th>
                  <th>Détail</th>
                </tr>
              </thead>
              <tbody>
                {audits.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="pill">
                      Aucune action enregistrée pour l&apos;instant.
                    </td>
                  </tr>
                ) : (
                  audits.map((l, i) => (
                    <tr key={`${l.at}-${i}`}>
                      <td>{l.at}</td>
                      <td>
                        <b>{l.action}</b>
                      </td>
                      <td>{l.actor}</td>
                      <td style={{ maxWidth: 360, fontSize: 12, wordBreak: "break-all" }}>
                        {l.detail}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
