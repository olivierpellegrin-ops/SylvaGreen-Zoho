import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import FicheDialog from "@/components/bo/FicheDialog";
import { synchroniserTampon } from "@/lib/actions";
import { derniereSynchro, listAffaires } from "@/lib/data";

// BOA-2 : Liste 1 « Tampon Zoho ».
export default async function TamponPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const affaires = await listAffaires();
  const synchro = await derniereSynchro();

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Tampon Zoho{" "}
          <small>Deals balisés « Carbon-Stop », base commune SylvaGreen Conseils</small>
        </h1>
        <div className="card">
          <div className="toolbar">
            <form action={synchroniserTampon}>
              <button className="btn solid">↻ Synchroniser</button>
            </form>
            <span className="pill">
              {synchro
                ? synchro.erreur
                  ? `Dernière synchro : ${synchro.at} — ÉCHEC : ${synchro.erreur}`
                  : `Dernière synchro : ${synchro.at} · ${synchro.creees} nouvelle(s), ${synchro.misesAJour} mise(s) à jour · ${affaires.length} affaires`
                : `Jamais synchronisée · ${affaires.length} affaires`}
            </span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
                <th>Bénéficiaire</th>
                <th>Financeur</th>
                <th>Région</th>
                <th>Étape Zoho</th>
                <th>MAJ Zoho</th>
                <th>État plateforme</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {affaires.map((a) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>
                  </td>
                  <td>{a.beneficiary}</td>
                  <td>{a.financeur}</td>
                  <td>{a.region}</td>
                  <td>{a.etape}</td>
                  <td>
                    {a.majZoho && a.obsolete ? (
                      <span className="badge b-upd">MAJ Zoho</span>
                    ) : (
                      <span className="pill">{a.majZoho}</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${a.obsolete ? "b-mid" : a.note !== null ? "b-mid" : "b-neutral"}`}>
                      {a.obsolete ? "ANALYSÉE (obsolète)" : a.etat}
                    </span>
                  </td>
                  <td>{a.note !== null ? <span className="note">{a.note}</span> : "—"}</td>
                  <td>
                    <FicheDialog affaire={a} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="demo-note">
          Badge « MAJ Zoho » = l&apos;affaire a été modifiée dans Zoho depuis la dernière analyse →
          l&apos;analyse est marquée obsolète (R-STAT-5), relançable depuis la fiche.
        </div>
      </div>
    </>
  );
}
