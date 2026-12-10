import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import AffairesMetrics from "@/components/bo/AffairesMetrics";
import AffairesTabs from "@/components/bo/AffairesTabs";
import BoHeader from "@/components/bo/BoHeader";
import { affairesSelection } from "@/lib/data";
import { retirerAffaire } from "@/lib/actions";

// BOA-6 : « Affaires à simuler » (sélection manuelle validée). Le retrait
// (brique A5) est RÉVERSIBLE : retour ANALYSEE, note conservée, aucune
// suppression. Une affaire ENVOYEE reste dans le jeu : pas de retrait.
export default async function ASimulerPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const selection = await affairesSelection();

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <AffairesMetrics />
        <AffairesTabs actif="simuler" />
        <h1>
          Affaires à simuler <small>sélection manuelle validée</small>
        </h1>
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
                <th>Bénéficiaire</th>
                <th>Note</th>
                <th>Région</th>
                <th>Statut</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {selection.map((a) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>
                  </td>
                  <td>{a.beneficiary}</td>
                  <td>
                    <span className="note">{a.note}</span>
                  </td>
                  <td>{a.region}</td>
                  <td>
                    <span className={`badge ${a.etat === "ENVOYEE" ? "b-mid" : "b-ok"}`}>
                      {a.etat === "ENVOYEE" ? "ENVOYÉE" : "SÉLECTIONNÉE"}
                    </span>
                  </td>
                  <td>
                    {a.etat === "ENVOYEE" ? (
                      <span className="pill">au jeu</span>
                    ) : (
                      <form action={retirerAffaire}>
                        <input type="hidden" name="affaireId" value={a.id} />
                        <button className="btn tiny danger">Retirer</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="toolbar" style={{ marginTop: 14 }}>
            <span className="pill">
              {selection.length} affaires prêtes · Jamais de suppression : le retrait est
              réversible, l&apos;archivage demande un motif.
            </span>
            <div className="spacer"></div>
            <a className="btn gold" href="/affaires/envoi">
              Envoyer au jeu →
            </a>
          </div>
        </div>
      </div>
    </>
  );
}
