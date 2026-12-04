import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import { affaires } from "@/lib/demo";

// BOA-7 : « Envoyer au jeu » — contrat GamePushLog, idempotent par zohoDealId.
export default async function EnvoiPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const selection = affaires.filter((a) => a.etat === "SELECTIONNEE" || a.etat === "ENVOYEE");
  const exemple = selection[0];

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
                <th>credibilityNote</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {selection.map((a) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>
                  </td>
                  <td>
                    <code>{a.zohoDealId}</code>
                  </td>
                  <td>{a.region}</td>
                  <td>{a.note}</td>
                  <td>
                    <span className="badge b-ok">{a.etat === "ENVOYEE" ? "Envoyée" : "Prête"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
{exemple
  ? JSON.stringify(
      {
        zohoDealId: exemple.zohoDealId,
        name: exemple.name,
        beneficiary: exemple.beneficiary,
        region: exemple.region,
        credibilityNote: exemple.note,
        dealType: "CB",
        targetAmountCents: 71400000,
        durationMonths: 71,
        triPct: 12,
        shortDescription: "…",
        longDescription: "…",
      },
      null,
      2
    )
  : ""}
          </pre>
          <div className="toolbar">
            <button className="btn gold">▶ Envoyer {selection.length} affaire(s) au jeu</button>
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
