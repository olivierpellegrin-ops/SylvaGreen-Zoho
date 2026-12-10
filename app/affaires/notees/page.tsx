import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import AffairesMetrics from "@/components/bo/AffairesMetrics";
import AffairesTabs from "@/components/bo/AffairesTabs";
import BoHeader from "@/components/bo/BoHeader";
import { listAffaires } from "@/lib/data";
import { selectionnerAffaire } from "@/lib/actions";

// BOA-5 : « Affaires notées », tri note décroissante. Sélection MANUELLE
// (brique A5) : le bouton passe l'affaire SELECTIONNEE, les états
// suivants (sélectionnée / envoyée) sont affichés en badges.
export default async function NoteesPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const tri = (await listAffaires()).sort((a, b) => (b.note ?? -1) - (a.note ?? -1));

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <AffairesMetrics />
        <AffairesTabs actif="notees" />
        <h1>
          Affaires notées <small>tri par note décroissante</small>
        </h1>
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Affaire</th>
                <th>Bénéficiaire</th>
                <th>Région</th>
                <th>Note</th>
                <th>État</th>
                <th>Rapport</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tri.map((a, i) => (
                <tr key={a.id}>
                  <td>{a.note !== null ? i + 1 : "—"}</td>
                  <td>
                    <b>{a.name}</b> {a.obsolete && <span className="badge b-upd">obsolète</span>}
                  </td>
                  <td>{a.beneficiary}</td>
                  <td>{a.region}</td>
                  <td>{a.note !== null ? <span className="note">{a.note}</span> : "—"}</td>
                  <td>
                    <span
                      className={`badge ${
                        a.etat === "ENVOYEE"
                          ? "b-ok"
                          : a.etat === "SELECTIONNEE"
                            ? "b-ok"
                            : a.note !== null
                              ? "b-mid"
                              : "b-neutral"
                      }`}
                    >
                      {a.etat === "ENVOYEE"
                        ? "ENVOYÉE"
                        : a.etat === "SELECTIONNEE"
                          ? "SÉLECTIONNÉE"
                          : a.note !== null
                            ? "ANALYSÉE"
                            : "EN ANALYSE"}
                    </span>
                  </td>
                  <td>
                    <span className="pill">{a.postes ? "8/8 postes" : "—"}</span>
                  </td>
                  <td>
                    {a.etat === "ENVOYEE" ? (
                      <span className="pill">au jeu</span>
                    ) : a.etat === "SELECTIONNEE" ? (
                      <span className="badge b-ok">sélectionnée</span>
                    ) : a.note !== null ? (
                      <form action={selectionnerAffaire}>
                        <input type="hidden" name="affaireId" value={a.id} />
                        <button className="btn tiny solid">Sélectionner</button>
                      </form>
                    ) : (
                      <button className="btn tiny ghost" disabled>
                        Sélectionner
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="demo-note">
          Sélection MANUELLE uniquement (cut automatique différé, décision actée). Une affaire
          obsolète reste sélectionnable mais le badge l&apos;invite à relancer l&apos;analyse.
        </div>
      </div>
    </>
  );
}
