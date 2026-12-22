import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import AffairesMetrics from "@/components/bo/AffairesMetrics";
import AffairesTabs from "@/components/bo/AffairesTabs";
import BoHeader from "@/components/bo/BoHeader";
import FicheDialog from "@/components/bo/FicheDialog";
import SyncButton from "@/components/bo/SyncButton";
import { derniereSynchro, listAffaires } from "@/lib/data";
import { prismaJeu } from "@/lib/dbJeu";

// BOA-2 : Liste 1 « Tampon Zoho ».
export default async function TamponPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const affaires = await listAffaires();
  const synchro = await derniereSynchro();

  // Fix 22/12 : présence réelle au stock du jeu (même lecture que la
  // page Envoi) — une ENVOYEE ABSENTE du stock redevient archivable
  // dans la fiche. Base du jeu injoignable : null, refus prudent
  // aligné sur le serveur.
  let auStock: Set<string | null> | null = null;
  try {
    const stock = await prismaJeu().readyDeal.findMany({
      select: { zohoDealId: true },
    });
    auStock = new Set(stock.map((s) => s.zohoDealId));
  } catch {
    auStock = null;
  }

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <AffairesMetrics />
        <AffairesTabs actif="tampon" />
        <h1>
          Tampon Zoho{" "}
          <small>Deals balisés « Carbon-Stop », base commune SylvaGreen Conseils</small>
        </h1>
        <div className="card">
          <div className="toolbar">
            <SyncButton />
            <span className="pill">
              {synchro
                ? synchro.erreur
                  ? `Dernière synchro : ${synchro.at} — ÉCHEC : ${synchro.erreur}`
                  : `Dernière synchro : ${synchro.at} · ${synchro.totales ?? "?"} affaire(s) lue(s) dans Zoho : ${synchro.creees ?? 0} nouvelle(s), ${synchro.misesAJour ?? 0} mise(s) à jour, ${synchro.inchangees ?? 0} inchangée(s), ${synchro.incompletes ?? 0} incomplète(s) · ${affaires.length} affaires`
                : `Jamais synchronisée · ${affaires.length} affaires`}
            </span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Affaire</th>
                <th>Bénéficiaire</th>
                <th>Financeur</th>
                <th>Montant financé</th>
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
                    <b>{a.name}</b>{" "}
                    {a.incomplete && (
                      <span className="badge b-bad">
                        incomplète : {a.manquants.join(" + ")} manquant
                      </span>
                    )}
                  </td>
                  <td>{a.beneficiary}</td>
                  <td>{a.financeur}</td>
                  <td>{a.montantFinance}</td>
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
                    <FicheDialog
                      affaire={a}
                      presenteAuJeu={auStock === null ? null : auStock.has(a.zohoDealId)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="demo-note">
          Badge « MAJ Zoho » = l&apos;affaire a été modifiée dans Zoho depuis la dernière analyse →
          l&apos;analyse est marquée obsolète (R-STAT-5), relançable depuis la fiche. Badge
          « incomplète » = SIREN (champ SIRET du compte) et/ou région (Billing_State) manquants :
          compléter la fiche du compte dans Zoho puis cliquer « Synchroniser », l&apos;affaire
          redevient disponible pour la due diligence.
        </div>
      </div>
    </>
  );
}
