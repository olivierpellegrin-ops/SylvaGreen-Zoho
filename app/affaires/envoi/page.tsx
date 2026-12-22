import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import AffairesMetrics from "@/components/bo/AffairesMetrics";
import AffairesTabs from "@/components/bo/AffairesTabs";
import BoHeader from "@/components/bo/BoHeader";
import { selectionPourEnvoi } from "@/lib/jeu";
import { prisma } from "@/lib/db";
import { prismaJeu } from "@/lib/dbJeu";
import { BALISE_JOUEURS, BALISE_ANIMATEURS, type PayloadJoueur, type PayloadAnimateur } from "@/lib/zoho";
import { envoyerAuJeu, envoyerJoueursAuJeu, envoyerAnimateursAuJeu, recalerMontageSpv } from "@/lib/actions";

// BOA-7 : « Envoyer au jeu » — contrat GamePushLog, idempotent par
// zohoDealId (unicité affaireId). Le payload embarque financeur et region
// (ciblage géographique des clubs + affichage frontoffice).
// Brique C5 (spec clubs v3.1 §4) : le même écran porte le bouton « Envoyer
// les investisseurs au jeu » — les contacts balisés « Club Investisseur »
// alimentent le tampon JoueurPotentiel de la base du jeu (D-CLB0b).
// Brique C9 (spec v3.1 §4-ter) : le triple envoi est COMPLET — le bouton
// « Envoyer les animateurs au jeu » alimente le tampon AnimateurPotentiel
// (balise « Animateur Club », même mécanique idempotente).
// Fix 22/12 (retour Olivier, cycle suppression → renvoi) : la page lit
// le STOCK RÉEL du jeu et affiche la présence de chaque affaire —
// « présente » ou « absente » (recréée au prochain envoi). Le bouton
// unique devient une synchronisation explicite : « Envoyer X · recréer
// Y ». Arbitrage Olivier : pas de suppression définitive, tout retrait
// du stock reste réversible par un clic.
export default async function EnvoiPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const lignes = await selectionPourEnvoi();
  const pretes = lignes.filter((l) => !l.envoyee);
  // FO-3 (D4/D5 actés) : affaires déjà poussées AVANT le re-basing de la
  // base de souscription sur l'apport — candidates au recalage du stock.
  const recalables = lignes.filter(
    (l) => l.envoyee && l.payload.apportSpvEuros !== null,
  );

  // Fix 22/12 : lecture du stock réel du jeu (même client base que la
  // console des clubs). Une ENVOYÉE absente du stock (supprimée côté
  // jeu) sera RE-CRÉÉE au prochain envoi : le jeu ignore les
  // zohoDealId présents, crée les absents (idempotence R5). Base du
  // jeu injoignable : présence « inconnue », la page reste lisible.
  let auStock: Set<string | null> | null = null;
  try {
    const stock = await prismaJeu().readyDeal.findMany({
      select: { zohoDealId: true },
    });
    auStock = new Set(stock.map((s) => s.zohoDealId));
  } catch {
    auStock = null;
  }
  const absentes =
    auStock !== null
      ? lignes.filter((l) => l.envoyee && !auStock.has(l.zohoDealId))
      : [];

  // Libellé du bouton unique de synchronisation.
  const partiesBouton: string[] = [];
  if (pretes.length > 0) partiesBouton.push(`Envoyer ${pretes.length}`);
  if (absentes.length > 0) partiesBouton.push(`recréer ${absentes.length}`);

  // Journal du flux n°2 : dernier payload envoyé par contact (JoueurPushLog).
  const joueursPousses = await prisma.joueurPushLog.findMany({
    orderBy: { pushedAt: "desc" },
    take: 100,
  });

  // Journal du flux n°3 : dernier payload envoyé par contact (AnimateurPushLog).
  const animateursPousses = await prisma.animateurPushLog.findMany({
    orderBy: { pushedAt: "desc" },
    take: 100,
  });

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <AffairesMetrics />
        <AffairesTabs actif="envoi" />
        <h1>
          Envoyer au jeu{" "}
          <small>contrat GamePushLog — idempotent par zohoDealId</small>
        </h1>
        <p className="muted small" style={{ margin: "0 0 10px" }}>
          R-AFF (22/12) : l&apos;envoi alimente le STOCK NATIONAL du jeu —
          les affaires n&apos;apparaissent aux clubs qu&apos;une fois
          affectées par l&apos;administrateur (onglet Clubs → Console
          des clubs) ; l&apos;animateur ne voit et ne simule que les
          affaires affectées à son club.
        </p>
        <p className="muted small" style={{ margin: "0 0 10px" }}>
          Cycle suppression → renvoi (fix 22/12) : une affaire supprimée du
          stock du jeu s&apos;affiche « absente » ci-dessous et est recréée
          au prochain envoi ; elle revient au stock au statut « à
          compléter », recalibrez-la (type, montant, durée, note) avant de
          l&apos;affecter à un club.
        </p>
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
                <th>Stock du jeu</th>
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
                  <td>
                    {!l.envoyee ? (
                      <span className="badge b-mid">à envoyer</span>
                    ) : auStock === null ? (
                      <span className="badge b-mid">inconnue</span>
                    ) : auStock.has(l.zohoDealId) ? (
                      <span className="badge b-ok">présente</span>
                    ) : (
                      <span className="badge b-bad">absente</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="toolbar">
            {lignes.length > 0 ? (
              <form action={envoyerAuJeu}>
                <button className="btn gold">
                  {partiesBouton.length > 0
                    ? `▶ ${partiesBouton.join(" · ")} affaire(s) au jeu`
                    : "▶ Stock du jeu à jour"}
                </button>
              </form>
            ) : (
              <button className="btn gold" disabled>
                ▶ Envoyer 0 affaire(s) au jeu
              </button>
            )}
            <span className="pill">
              Chaque payload est POUSSÉ au stock du jeu (POST /api/game-push, secret partagé) ;
              une affaire déjà présente au stock est ignorée (idempotence zohoDealId),
              une affaire absente (supprimée du jeu) est recréée — le bouton
              synchronise le stock complet à chaque clic.
            </span>
          </div>
          {recalables.length > 0 ? (
            <div className="toolbar">
              <form action={recalerMontageSpv}>
                <button className="btn ghost">
                  ↻ Recaler {recalables.length} affaire(s) du stock du jeu sur
                  l&apos;apport du montage SPV
                </button>
              </form>
              <span className="pill">
                FO-3 (brique 3 « Économie réelle ») : ces affaires ont été poussées
                avant le calage de la souscription sur l&apos;apport (base = prix HT).
                Le recalage met à jour leur fiche du stock du jeu — base de
                souscription = apport du montage, montage SPV complet — sans toucher
                aux copies déjà simulées dans les clubs. À faire APRÈS
                npm run db:push côté jeu.
              </span>
            </div>
          ) : null}
        </div>

        {/* ----- Brique C5 : flux n°2 « Joueurs » (spec clubs v3.1 §4) ----- */}
        <div className="card">
          <h2>
            Flux n°2 « Joueurs » — contacts balisés «&nbsp;{BALISE_JOUEURS}&nbsp;»
            ({joueursPousses.length} déjà envoyés)
          </h2>
          <p className="pill">
            La balise est posée à la main dans le CRM (liste Contacts → balises) ·
            champs lus : nom, prénom, email, code postal (dept), ville, région, source ·
            les leads balisés suivront avec la prospection.
          </p>
          {joueursPousses.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>zohoContactId</th>
                  <th>email</th>
                  <th>dept</th>
                  <th>ville</th>
                  <th>région</th>
                  <th>source</th>
                  <th>envoyé le</th>
                </tr>
              </thead>
              <tbody>
                {joueursPousses.map((l) => {
                  const p = l.payload as unknown as PayloadJoueur;
                  return (
                    <tr key={l.id}>
                      <td>
                        <b>{[p.prenom, p.nom].filter(Boolean).join(" ")}</b>
                      </td>
                      <td>
                        <code>{p.zohoContactId}</code>
                      </td>
                      <td>{p.email}</td>
                      <td>
                        {p.departement ?? (
                          <span className="badge b-mid">à compléter dans Zoho</span>
                        )}
                      </td>
                      <td>{p.ville ?? "—"}</td>
                      <td>{p.region ?? "—"}</td>
                      <td>{p.source ?? "—"}</td>
                      <td>
                        {new Date(l.pushedAt).toLocaleDateString("fr-FR")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="pill">Aucun investisseur encore envoyé au jeu.</p>
          )}
          <div className="toolbar">
            <form action={envoyerJoueursAuJeu}>
              <button className="btn gold">▶ Envoyer les investisseurs au jeu</button>
            </form>
            <span className="pill">
              Idempotent par zohoContactId · un contact re-poussé met à jour sa fiche
              sans casser le rattachement (R-CLB-7) · sans email = ignoré · sans dept =
              badge « à compléter dans Zoho ».
            </span>
          </div>
        </div>

        {/* ----- Brique C9 : flux n°3 « Animateurs » (spec clubs v3.1 §4-ter) ----- */}
        <div className="card">
          <h2>
            Flux n°3 « Animateurs » — contacts balisés «&nbsp;{BALISE_ANIMATEURS}&nbsp;»
            ({animateursPousses.length} déjà envoyés)
          </h2>
          <p className="pill">
            La balise est posée à la main sur la fiche contact du candidat (liste
            Contacts → balises) · champs lus : nom, email, téléphone, code postal
            (dept), ville, région · l&apos;email est le login du futur BO animateur.
          </p>
          {animateursPousses.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>zohoContactId</th>
                  <th>email</th>
                  <th>téléphone</th>
                  <th>dept</th>
                  <th>ville</th>
                  <th>région</th>
                  <th>envoyé le</th>
                </tr>
              </thead>
              <tbody>
                {animateursPousses.map((l) => {
                  const p = l.payload as unknown as PayloadAnimateur;
                  return (
                    <tr key={l.id}>
                      <td>
                        <b>{p.nom}</b>
                      </td>
                      <td>
                        <code>{p.zohoContactId}</code>
                      </td>
                      <td>{p.email}</td>
                      <td>{p.telephone ?? "—"}</td>
                      <td>
                        {p.departement ?? (
                          <span className="badge b-mid">à compléter dans Zoho</span>
                        )}
                      </td>
                      <td>{p.ville ?? "—"}</td>
                      <td>{p.region ?? "—"}</td>
                      <td>
                        {new Date(l.pushedAt).toLocaleDateString("fr-FR")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="pill">Aucun animateur encore envoyé au jeu.</p>
          )}
          <div className="toolbar">
            <form action={envoyerAnimateursAuJeu}>
              <button className="btn gold">▶ Envoyer les animateurs au jeu</button>
            </form>
            <span className="pill">
              Idempotent par zohoContactId · un contact re-poussé met à jour sa fiche
              sans toucher au statut ni aux clubs animés (R-CLB-11) · sans email =
              ignoré · sans dept = badge « à compléter dans Zoho ».
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
