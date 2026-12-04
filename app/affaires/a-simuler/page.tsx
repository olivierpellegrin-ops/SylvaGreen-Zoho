import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { affaires } from "@/lib/demo";

// BOA-6 : Liste 3 « Affaires à simuler » (sélection manuelle validée).
export default async function ASimulerPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const selection = affaires.filter((a) => a.etat === "SELECTIONNEE" || a.etat === "ENVOYEE");

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Liste 3 — Affaires à simuler <small>sélection manuelle validée</small>
        </h1>
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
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
                  <td>
                    <span className="note">{a.note}</span>
                  </td>
                  <td>{a.region}</td>
                  <td>
                    <span className="badge b-ok">{a.etat}</span>
                  </td>
                  <td>
                    <button className="btn tiny danger">Retirer</button>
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
