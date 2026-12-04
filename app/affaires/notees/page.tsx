import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { affaires } from "@/lib/demo";

// BOA-5 : Liste 2 « Affaires notées », tri note décroissante.
export default async function NoteesPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const tri = [...affaires].sort((a, b) => (b.note ?? -1) - (a.note ?? -1));

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Liste 2 — Affaires notées <small>tri par note décroissante</small>
        </h1>
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Affaire</th>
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
                  <td>{a.region}</td>
                  <td>{a.note !== null ? <span className="note">{a.note}</span> : "—"}</td>
                  <td>
                    <span className={`badge ${a.note !== null ? "b-mid" : "b-neutral"}`}>
                      {a.note !== null ? "ANALYSÉE" : "EN ANALYSE"}
                    </span>
                  </td>
                  <td>
                    <span className="pill">{a.postes ? "8/8 postes" : "—"}</span>
                  </td>
                  <td>
                    {a.note !== null ? (
                      <button className="btn tiny solid">Sélectionner</button>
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
