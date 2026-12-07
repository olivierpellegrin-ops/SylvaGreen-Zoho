import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { listAffaires } from "@/lib/data";
import { synchroniserTamponAction } from "./tampon/actions";

// BOA-1 : accueil / vue d'ensemble.
export default async function AffairesPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const affaires = await listAffaires();
  const tampon = affaires.length;
  const notees = affaires.filter((a) => a.note !== null).length;
  const selectionnees = affaires.filter((a) => a.etat === "SELECTIONNEE" || a.etat === "ENVOYEE").length;
  const envoyees = affaires.filter((a) => a.etat === "ENVOYEE").length;
  const obsoletees = affaires.filter((a) => a.obsolete).length;

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Accueil <small>club.sylvagreen-capital.fr/affaires — session administrateur</small>
        </h1>
        <div className="kpis">
          <div className="kpi">
            <div className="lab">Tampon Zoho</div>
            <div className="val vert">{tampon}</div>
          </div>
          <div className="kpi">
            <div className="lab">Notées</div>
            <div className="val mint">{notees}</div>
          </div>
          <div className="kpi">
            <div className="lab">À simuler</div>
            <div className="val or">{selectionnees}</div>
          </div>
          <div className="kpi">
            <div className="lab">Envoyées au jeu</div>
            <div className="val">{envoyees}</div>
          </div>
          <div className="kpi">
            <div className="lab">Analyses obsolètes</div>
            <div className="val" style={{ color: "#a32222" }}>
              {obsoletees}
            </div>
          </div>
        </div>
        <div className="grid2">
          <div className="card">
            <h2>Dernières affaires du tampon</h2>
            <table>
              <thead>
                <tr>
                  <th>Affaire</th>
                  <th>Balise</th>
                  <th>État</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {affaires.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}</td>
                    <td>
                      <span className="badge b-ok">Carbon-Stop</span>
                    </td>
                    <td>
                      <span className="badge b-mid">{a.etat}</span>
                    </td>
                    <td>{a.note !== null ? <span className="note">{a.note}</span> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h2>Actions rapides</h2>
            <p style={{ marginBottom: 12, fontSize: "13.5px", color: "var(--soft)" }}>
              Synchroniser le tampon Zoho, lancer la due diligence, sélectionner puis envoyer au jeu.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <form action={synchroniserTamponAction}>
                <button className="btn solid" type="submit">
                  ↻ Synchroniser le tampon
                </button>
              </form>
              <a className="btn ghost" href="/affaires/tampon">
                Tampon Zoho
              </a>
              <a className="btn ghost" href="/affaires/criteres">
                Critères de notation
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
