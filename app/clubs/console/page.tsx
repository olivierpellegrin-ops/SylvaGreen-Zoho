import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import {
  departementParCode,
  porteeEntre,
  regionDe,
} from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import JoueursKpis from "@/components/bo/JoueursKpis";
import BandeauErreurEpemere from "@/components/bo/BandeauErreurEpemere";
import { affecterAffaire, retirerAffectation } from "@/app/clubs/actions";
import {
  annulerInvitation,
  rattacherJoueur,
  retirerRattachement,
} from "@/app/clubs/joueurs/actions";

// Console d'affectation CLB-6 (brique C6, spec v3.1 §9) : un seul écran
// ADMINISTRATEUR pour piloter chaque club — affaires affectées (actions
// C3 : affecter / retirer, R-CLB-1 à 5), membres et invitations (actions
// C6 : rattacher / retirer / annuler, R-CLB-6 à 8) — plus la fedbox des
// affaires fédérées (R-CLB-9, POSÉE en C7) : une affaire déclarée
// « fédérée » à l'affectation (une NATIONALE confirmée), avec son taux
// de remplissage GLOBAL lu dans la base Souscription (écrite par le jeu
// en mode actif, 0 € en simulation).
// Les pools du bas de chaque club proposent le stock d'affaires non
// affectées et les joueurs du tampon du département, en mode SIMULATION
// (R-CLB-2 : affectation libre ; la case « fédérée » du pool est
// protégée par la garde NATIONALE, R-CLB-9).

function PillPortee({ portee }: { portee: string }) {
  const cls =
    portee === "LOCALE"
      ? "clb-pill-loc"
      : portee === "VOISINAGE"
        ? "clb-pill-vois"
        : "clb-pill-nat";
  return <span className={`clb-pill ${cls}`}>{portee}</span>;
}

function PillStatutClub({ statut }: { statut: string }) {
  if (statut === "ANIME") {
    return <span className="clb-pill clb-pill-anime">ANIMÉ</span>;
  }
  if (statut === "ARCHIVE") {
    return <span className="clb-pill clb-pill-arch">ARCHIVÉ</span>;
  }
  return <span className="clb-pill clb-pill-pros">PROSPECT</span>;
}

// Montants de la fedbox (C7) : format euros français.
function euros(cents: number): string {
  return (cents / 100).toLocaleString("fr-FR", {
    style: "currency",
    currency: "EUR",
  });
}

// Fix 22/12 (retour Olivier : crash au retrait d'une affaire
// consommée) : bandeau ?erreur=consommee quand retirerAffectation
// refuse le retrait (garde C4), même pattern que le fix 15/12 de la
// fiche club.
export default async function ConsolePage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";
  const sp = await searchParams;
  const erreurRetrait =
    typeof sp.erreur === "string" && sp.erreur === "consommee"
      ? "Affaire consommée par une session du club : le retrait est fermé (l'historique des parties est intangible)."
      : null;

  try {
    const jeu = prismaJeu();
    const [clubs, joueurs, affaires, souscriptions, usersKyc] = await Promise.all([
      jeu.club.findMany({
        orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
        include: {
          affectations: { include: { affaire: true } },
          membres: { include: { joueur: true } },
          sessions: { orderBy: { createdAt: "asc" } },
        },
      }),
      jeu.joueurPotentiel.findMany({
        orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
      }),
      jeu.readyDeal.findMany({ orderBy: { name: "asc" } }),
      // C7 : taux de remplissage global des affaires fédérées.
      jeu.souscription.groupBy({
        by: ["affaireId"],
        _sum: { montantCents: true },
      }),
      // C8 : comptes KYC validés (rapprochement email du tampon).
      jeu.user.findMany({
        where: { kycStatut: "VALIDE" },
        select: { email: true },
      }),
    ]);

    // R-AFF (22/12, arbitrage Olivier) : mutualisation visible —
    // le pool d'affectation affiche combien de clubs portent déjà
    // chaque affaire du stock (une même affaire peut vivre dans
    // plusieurs clubs : une affectation par club, la case « fédérée »
    // restant réservée aux NATIONALE confirmées, R-CLB-9).
    const nbClubsParAffaire = new Map<string, number>();
    for (const club of clubs) {
      for (const a of club.affectations) {
        nbClubsParAffaire.set(
          a.affaireId,
          (nbClubsParAffaire.get(a.affaireId) ?? 0) + 1
        );
      }
    }

    // Fedbox (R-CLB-9, posée en C7) : affaires marquées FÉDÉRÉES à
    // l'affectation — une NATIONALE confirmée proposée dans plusieurs
    // clubs SIMULTANÉMENT (elle peut n'en toucher qu'un pour l'instant,
    // en attente des affectations des autres clubs).
    const partagees = new Map<
      string,
      {
        nom: string;
        dept: string | null;
        clubs: string[];
        targetCents: number | null;
      }
    >();
    for (const club of clubs) {
      for (const a of club.affectations) {
        if (!a.federee) continue;
        const e =
          partagees.get(a.affaireId) ??
          {
            nom: a.affaire.name,
            dept: a.affaire.departement,
            clubs: [] as string[],
            targetCents: a.affaire.targetAmountCents,
          };
        if (!e.clubs.includes(club.nom)) e.clubs.push(club.nom);
        partagees.set(a.affaireId, e);
      }
    }
    const federees = [...partagees.entries()].map(([affaireId, e]) => ({
      affaireId,
      ...e,
    }));

    // Taux de remplissage GLOBAL (C7) : la table Souscription est écrite
    // par le jeu en mode actif (lecture seule ici), vide en simulation.
    const souscritParAffaire = new Map<string, number>(
      souscriptions.map((s) => [s.affaireId, s._sum.montantCents ?? 0]),
    );

    // KPI du tampon (partagé avec CLB-4).
    const membresPrincipaux = new Set(
      clubs
        .flatMap((c) => c.membres)
        .filter(
          (m) => m.principal && m.statut !== "SORTI" && m.statut !== "BLOQUE",
        )
        .map((m) => m.joueurId),
    );
    const nbInvitations = clubs
      .flatMap((c) => c.membres)
      .filter((m) => !m.principal && m.statut === "INVITE").length;

    // C8 : KPI KYC (R-CLB-10) : joueurs du tampon dont le compte
    // rapproché par email a un KYC validé (validation en CLB-5).
    const nbKyc = joueurs.filter((j) =>
      usersKyc.some((u) => u.email.toLowerCase() === j.email.toLowerCase()),
    ).length;

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="console" />
          <h1>
            Console des clubs{" "}
            <small>
              écran CLB-6 — affectations, membres et invitations, club par club
            </small>
          </h1>
          {erreurRetrait ? (
            <BandeauErreurEpemere message={erreurRetrait} />
          ) : null}

          <JoueursKpis
            tampon={joueurs.length}
            disponibles={
              joueurs.filter(
                (j) => j.statut !== "ECARTE" && !membresPrincipaux.has(j.id),
              ).length
            }
            membres={membresPrincipaux.size}
            invitations={nbInvitations}
            kyc={nbKyc}
          />

          {clubs.length === 0 ? (
            <div className="card">
              <p className="clb-vide">
                Aucun club pour l&apos;instant — créer le premier club depuis
                une fiche département de la carte (CLB-1 → CLB-2).
              </p>
            </div>
          ) : (
            <div className="clb6-cards">
              {clubs.map((club) => {
                const dept = departementParCode(club.codeDept);
                const sessionLiee = club.sessions[0] ?? null;

                const principaux = club.membres.filter(
                  (m) => m.principal && m.statut !== "SORTI" && m.statut !== "BLOQUE",
                );
                const invites = club.membres.filter(
                  (m) => !m.principal && m.statut === "INVITE",
                );

                // Pool du stock : affaires pas encore affectées à ce club,
                // les plus proches d'abord (LOCALE, VOISINAGE, NATIONALE).
                const pool = affaires
                  .filter((a) => !club.affectations.some((x) => x.affaireId === a.id))
                  .map((a) => ({ a, portee: porteeEntre(club.codeDept, a.departement) }))
                  .sort((x, y) => x.portee.localeCompare(y.portee) || x.a.name.localeCompare(y.a.name));

                // Pool du tampon : joueurs du dept disponibles.
                const poolJoueurs = joueurs.filter(
                  (j) => j.codeDept === club.codeDept && j.statut === "DISPONIBLE",
                );

                return (
                  <div key={club.id} className="clb6-clubcard card">
                    <h3>
                      <Link href={`/clubs/club/${club.id}`}>{club.nom}</Link>{" "}
                      <PillStatutClub statut={club.statut} />
                    </h3>
                    <div className="clb-frow-sub">
                      {dept ? `${dept.nom} (${club.codeDept})` : club.codeDept}
                      {club.ville ? ` · ${club.ville}` : ""} ·{" "}
                      {regionDe(club.codeDept) ?? "région ?"} · horizon{" "}
                      {club.horizonAnnee ?? "?"} · session :{" "}
                      {sessionLiee ? sessionLiee.name : "aucune"}
                    </div>

                    <div className="clb6-colhead">
                      Affaires affectées ({club.affectations.length})
                    </div>
                    {club.affectations.length === 0 ? (
                      <p className="clb-vide">Aucune affaire affectée.</p>
                    ) : (
                      club.affectations.map((a) => {
                        const federee = a.federee;
                        return (
                          <div key={a.id} className="clb-frow">
                            {a.affaire.favourite ? (
                              <span className="clb-fav" title="coup de cœur" />
                            ) : (
                              <span className="clb-aff-mark" />
                            )}
                            <div className="clb-frow-main">
                              <strong>{a.affaire.name}</strong>
                              <span className="clb-frow-sub">
                                {a.affaire.departement
                                  ? `${departementParCode(a.affaire.departement)?.nom ?? a.affaire.departement} (${a.affaire.departement})`
                                  : "sans département"}
                              </span>
                            </div>
                            <div className="clb-frow-acts">
                              {federee && (
                                <span className="clb-pill clb-pill-nat">FÉDÉRÉE</span>
                              )}
                              <PillPortee portee={a.portee} />
                              <form action={retirerAffectation}>
                                <input type="hidden" name="affectationId" value={a.id} />
                                <input type="hidden" name="retour" value="/clubs/console" />
                                <button className="clb-btn-min retirer" type="submit">
                                  Retirer
                                </button>
                              </form>
                            </div>
                          </div>
                        );
                      })
                    )}

                    {pool.length > 0 && (
                      <>
                        <div className="clb6-colhead">Ajouter une affaire du stock</div>
                        <form action={affecterAffaire} className="clb-frow-act">
                          <input type="hidden" name="clubId" value={club.id} />
                          <select name="affaireId" className="clb-field-large">
                            {pool.map(({ a, portee }) => {
                              const nb = nbClubsParAffaire.get(a.id) ?? 0;
                              return (
                                <option key={a.id} value={a.id}>
                                  {a.name} —{" "}
                                  {a.departement
                                    ? `${departementParCode(a.departement)?.nom ?? a.departement} (${a.departement})`
                                    : "sans dept"}{" "}
                                  ({portee})
                                  {nb > 0
                                    ? ` · déjà affectée à ${nb} club${nb > 1 ? "s" : ""}`
                                    : ""}
                                </option>
                              );
                            })}
                          </select>
                          <span className="clb-fedcase">
                            <input
                              type="checkbox"
                              name="federee"
                              id={`fed-${club.id}`}
                            />
                            {" "}
                            <label htmlFor={`fed-${club.id}`}>
                              fédérée (NATIONALE confirmée)
                            </label>
                          </span>
                          <button className="clb-btn-min" type="submit">
                            + Affecter
                          </button>
                        </form>
                      </>
                    )}

                    <div className="clb6-colhead">
                      Membres ({principaux.length}
                      {invites.length > 0 ? ` + ${invites.length} inv.` : ""})
                    </div>
                    {principaux.length + invites.length === 0 ? (
                      <p className="clb-vide">
                        Aucun membre — rattacher un joueur du tampon ci-dessous.
                      </p>
                    ) : (
                      <>
                        {principaux.map((m) => (
                          <div key={m.id} className="clb-frow">
                            <span className="clb-joueur-mark" />
                            <div className="clb-frow-main">
                              <Link href={`/clubs/joueurs/${m.joueurId}`}>
                                {[m.joueur.prenom, m.joueur.nom].filter(Boolean).join(" ")}
                              </Link>
                              <span className="clb-frow-sub">
                                {m.joueur.ville ?? "ville ?"}
                              </span>
                            </div>
                            <span className="clb-pill clb-pill-aff">PRINCIPAL</span>
                            <form action={retirerRattachement}>
                              <input type="hidden" name="membreId" value={m.id} />
                              <button className="clb-btn-min retirer" type="submit">
                                Retirer
                              </button>
                            </form>
                          </div>
                        ))}
                        {invites.map((m) => (
                          <div key={m.id} className="clb-frow">
                            <span className="clb-joueur-mark" />
                            <div className="clb-frow-main">
                              <Link href={`/clubs/joueurs/${m.joueurId}`}>
                                {[m.joueur.prenom, m.joueur.nom].filter(Boolean).join(" ")}
                              </Link>
                              <span className="clb-frow-sub">invitation en attente</span>
                            </div>
                            <span className="clb-pill clb-pill-inv">INVITÉ</span>
                            <form action={annulerInvitation}>
                              <input type="hidden" name="membreId" value={m.id} />
                              <button className="clb-btn-min retirer" type="submit">
                                Annuler
                              </button>
                            </form>
                          </div>
                        ))}
                      </>
                    )}

                    {club.statut !== "ARCHIVE" && (
                      <>
                        <div className="clb6-colhead">
                          Rattacher depuis le tampon du département
                        </div>
                        {poolJoueurs.length === 0 ? (
                          <p className="clb-vide">
                            Aucun joueur disponible sur ce département.
                          </p>
                        ) : (
                          <form action={rattacherJoueur} className="clb-frow-act">
                            <input type="hidden" name="clubId" value={club.id} />
                            <select name="joueurId" className="clb-field-large">
                              {poolJoueurs.map((j) => (
                                <option key={j.id} value={j.id}>
                                  {[j.prenom, j.nom].filter(Boolean).join(" ")} —{" "}
                                  {j.ville ?? "ville ?"}
                                </option>
                              ))}
                            </select>
                            <button className="clb-btn-min" type="submit">
                              + Rattacher
                            </button>
                          </form>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {federees.length > 0 && (
            <div className="clb6-fedbox card">
              <h2>Affaires fédérées ({federees.length})</h2>
              {federees.map((e) => {
                const souscrit = souscritParAffaire.get(e.affaireId) ?? 0;
                const taux =
                  e.targetCents !== null && e.targetCents > 0
                    ? Math.round((souscrit / e.targetCents) * 1000) / 10
                    : null;
                return (
                  <div key={e.affaireId} className="clb-frow">
                    <span className="clb-aff-mark" />
                    <div className="clb-frow-main">
                      <strong>{e.nom}</strong>
                      <span className="clb-frow-sub">
                        {`partagée par ${e.clubs.length} club(s) : ${e.clubs.join(", ")}`}
                        {" · souscrit "}
                        {euros(souscrit)}
                        {e.targetCents !== null
                          ? ` / ${euros(e.targetCents)}${taux !== null ? ` (${taux} %)` : ""}`
                          : " / cible ?"}
                      </span>
                    </div>
                    <span className="clb-pill clb-pill-nat">FÉDÉRÉE</span>
                  </div>
                );
              })}
              <p className="clb-note">
                R-CLB-9 (posée en C7) : toutes les souscriptions d&apos;une
                affaire fédérée remontent dans la base UNIQUE Souscription —
                le club n&apos;est qu&apos;un canal d&apos;entrée, et le taux
                de remplissage GLOBAL de l&apos;affaire pilote la clôture. Le
                jeu écrit ces lignes en mode actif : 0,00 € en simulation.
              </p>
            </div>
          )}

          <p className="clb-note">
            Mode SIMULATION : les affectations et rattachements sont libres
            (R-CLB-2) et la portée se déduit de la géographie (R-CLB-1). Le
            badge FÉDÉRÉE signale une affaire déclarée fédérée à
            l&apos;affectation (case du pool, NATIONALE confirmée seulement,
            R-CLB-9). La bascule en mode ACTIF (R-CLB-10) exigera des affaires
            confirmées et des KYC validés (brique C8).
          </p>
        </div>
      </>
    );
  } catch (error) {
    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="console" />
          <h1>
            Console des clubs <small>écran CLB-6</small>
          </h1>
          <div className="demo-note">
            Base du jeu non joignable — vérifier <b>GAME_DATABASE_URL</b> dans
            le fichier .env (la base SylvaGreen Club doit tourner : docker
            compose up -d du repo sylvagreen-club-v3, port 5433) puis relancer
            npm run dev.
            <br />
            Détail : {String(error).slice(0, 300)}
          </div>
        </div>
      </>
    );
  }
}
