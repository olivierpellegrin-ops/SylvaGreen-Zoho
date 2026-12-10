import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { selectionPourEnvoi } from "@/lib/jeu";
import { envoyerAuJeu } from "@/lib/actions";

// BOA-7 : « Envoyer au jeu » — contrat GamePushLog, idempotent par
// zohoDealId (unicité affaireId). Le payload embarque financeur et region
// (ciblage géographique des clubs + affichage frontoffice).
export default async function EnvoiPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const lignes = await selectionPourEnvoi();
  const pretes = lignes.filter((l) => !l.envoyee);
  const exemple = pretes[0] ?? lignes[0];

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Envoyer au jeu{" "}
          <small>contrat GamePushLog — idempotent par zohoDealId</small>
        </h1>
        <div className="card">
          <h2>Charges utiles à envoyer</h2>
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
                <th>zohoDealId</th>
                <th>region</th>
                <th>dept</th>
                <th>ville</th>
                <th>credibilityNote</th>
                <th>financeur</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.id}>
                  <td>
                    <b>{l.name}</b>
                  </td>
                  <td>
                    <code>{l.zohoDealId}</code>
                  </td>
                  <td>{l.payload.region ?? "—"}</td>
                  <td>{l.payload.departement ?? "—"}</td>
                  <td>{l.payload.ville ?? "—"}</td>
                  <td>{l.payload.credibilityNote ?? "—"}</td>
                  <td>{l.payload.financeur ?? "—"}</td>
                  <td>
                    <span className={`badge ${l.envoyee ? "b-mid" : "b-ok"}`}>
                      {l.envoyee ? "Envoyée" : "Prête"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {exemple && (
            <pre
              style={{
                background: "var(--slate)",
                color: "#d1fae5",
                borderRadius: 10,
                padding: 14,
                fontSize: 12,
                overflow: "auto",
                margin: "14px 0",
              }}
            >
{JSON.stringify(exemple.payload, null, 2)}
            </pre>
          )}
          <div className="toolbar">
            {pretes.length > 0 ? (
              <form action={envoyerAuJeu}>
                <button className="btn gold">▶ Envoyer {pretes.length} affaire(s) au jeu</button>
              </form>
            ) : (
              <button className="btn gold" disabled>
                ▶ Envoyer 0 affaire(s) au jeu
              </button>
            )}
            <span className="pill">
              Un doublon zohoDealId est ignoré (idempotence) · une affaire déjà envoyée n&apos;est
              pas re-pushée.
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
