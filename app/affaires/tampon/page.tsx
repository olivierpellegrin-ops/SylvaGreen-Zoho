import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import FicheDialog from "@/components/bo/FicheDialog";
import { listAffaires } from "@/lib/data";
import { synchroniserTamponAction } from "./actions";

// BOA-2 : « Tampon Zoho » + bouton de synchro réel (brique A3).
export default async function TamponPage({
  searchParams,
}: {
  searchParams: Promise<{ sync?: string; n?: string; msg?: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");

  const sp = await searchParams;
  const affaires = await listAffaires();

  let statut: { texte: string; classe: string } | null = null;
  if (sp.sync === "ok") {
    statut = { texte: `Synchro terminée : ${sp.n ?? 0} affaire(s) vue(s) dans Zoho.`, classe: "b-ok" };
  } else if (sp.sync === "absent") {
    statut = { texte: "Credentials Zoho absents du .env (ZOHO_CLIENT_ID / SECRET / REFRESH_TOKEN).", classe: "b-bad" };
  } else if (sp.sync === "erreur") {
    statut = { texte: `Échec synchro Zoho : ${sp.msg ?? "erreur inconnue"}`, classe: "b-bad" };
  }

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Tampon Zoho{" "}
          <small>Deals balisés « Carbon-Stop », base commune SylvaGreen Conseils</small>
        </h1>
        {statut && (
          <p>
            <span className={`badge ${statut.classe}`}>{statut.texte}</span>
          </p>
        )}
        <div className="card">
          <div className="toolbar">
            <form action={synchroniserTamponAction}>
              <button className="btn solid" type="submit">
                ↻ Synchroniser
              </button>
            </form>
            <span className="pill">{affaires.length} affaires en base</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
                <th>Bénéficiaire</th>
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
