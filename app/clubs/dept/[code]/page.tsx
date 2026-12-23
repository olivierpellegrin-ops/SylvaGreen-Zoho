import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import BandeauErreurEpemere from "@/components/bo/BandeauErreurEpemere";
import { departementParCode, voisinsDe } from "@/lib/departements";
import { HORIZONS } from "@/lib/horizons";
import {
  affecterAffaire,
  creerClub,
  retirerAffectation,
} from "@/app/clubs/actions";
import {
  ecarterJoueur,
  rattacherJoueur,
  restaurerJoueur,
  retirerRattachement,
} from "@/app/clubs/joueurs/actions";

// Fiche département CLB-2 (brique C3, spec clubs v3.1 §9) — écran de
// pilotage ADMINISTRATEUR (D-CLB0b) ouvert depuis le panneau latéral
// de la carte CLB-1. Trois volets :
//   - Clubs : créer un club (naît PROSPECT, §7 étape 3), rejoindre sa
//     fiche CLB-3 ;
//   - Affaires : les affaires du département avec affectation aux
//     clubs du dept (boutons Affecter/Retirer, R-CLB-1 à 5) + les
//     affectations croisées (affaires d'autres depts affectées aux
//     clubs d'ici, portée VOISINAGE/NATIONALE) ;
//   - Joueurs : le tampon du département, en lecture seule — le
//     rattachement des joueurs arrive avec la brique C6 (R-CLB-6 à 8).

const TYPE_LABELS: Record<string, string> = {
  CREDIT_BAIL: "Crédit-bail",
  CAPITAL: "Capital",
  PRET_PARTICIPATIF: "Participatif",
};

function PillPortee({ portee }: { portee: string }) {
  const cls =
    portee === "LOCALE" ? "clb-pill-loc" : portee === "VOISINAGE" ? "clb-pill-vois" : "clb-pill-nat";
  return <span className={`clb-pill ${cls}`}>{portee}</span>;
}

function PillStatut({ statut }: { statut: string }) {
  if (statut === "ANIME") {
    return <span className="clb-pill clb-pill-anime">ANIMÉ</span>;
  }
  if (statut === "ARCHIVE") {
    return <span className="clb-pill clb-pill-arch">ARCHIVÉ</span>;
  }
  return <span className="clb-pill clb-pill-pros">PROSPECT</span>;
}

export default async function FicheDeptPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";

  const { code } = await params;
  // Fix 22/12 : bandeau ?erreur=consommee quand retirerAffectation
  // refuse le retrait d'une affaire consommée (garde C4).
  const sp = await searchParams;
  const erreurRetrait =
    typeof sp.erreur === "string" && sp.erreur === "consommee"
      ? "Affaire consommée par une session du club : le retrait est fermé (l'historique des parties est intangible)."
      : null;
  const dept = departementParCode(code);
  if (!dept) notFound();

  try {
    const jeu = prismaJeu();
    const [clubs, affairesDept, affectations, membresClubs, sessionsLiees, joueursDept, membresJoueurs] =
      await Promise.all([
        jeu.club.findMany({
          where: { codeDept: code },
          orderBy: [{ statut: "asc" }, { nom: "asc" }],
        }),
        jeu.readyDeal.findMany({
          where: { departement: code },
          orderBy: { pushedAt: "desc" },
        }),
        jeu.clubAffaire.findMany({
          where: { club: { codeDept: code } },
          include: { club: true, affaire: true },
        }),
        jeu.clubMembre.findMany({
          where: { club: { codeDept: code }, statut: { notIn: ["SORTI", "BLOQUE"] } },
          select: { clubId: true },
        }),
        jeu.clubSession.findMany({
          where: { club: { codeDept: code } },
          select: { clubId: true, invitationCode: true, name: true, isOpen: true },
        }),
        jeu.joueurPotentiel.findMany({
          where: { codeDept: code },
          orderBy: [{ nom: "asc" }, { prenom: "asc" }],
        }),
        jeu.clubMembre.findMany({
          where: { joueur: { codeDept: code }, statut: { notIn: ["SORTI", "BLOQUE"] } },
          include: { club: true },
        }),
      ]);

    // Code session du club rattaché (brique C4 pour la création propre).
    const sessionParClub = new Map<string, string>();
    for (const s of sessionsLiees) {
      if (s.clubId !== null && !sessionParClub.has(s.clubId)) {
        sessionParClub.set(s.clubId, s.invitationCode);
      }
    }
    const nbMembresParClub = new Map<string, number>();
    for (const m of membresClubs) {
      nbMembresParClub.set(m.clubId, (nbMembresParClub.get(m.clubId) ?? 0) + 1);
    }
    // Rattachement de chaque joueur du dept (C6 : affichage + retrait) —
    // le membre PRINCIPAL prime sur les invitations en attente.
    const membreParJoueur = new Map<string, (typeof membresJoueurs)[number]>();
    for (const m of membresJoueurs) {
      if (m.principal || !membreParJoueur.has(m.joueurId)) {
        membreParJoueur.set(m.joueurId, m);
      }
    }

    // Club de rattachement par défaut du dept (R-CLB-6) : premier ANIME,
    // sinon premier club non archivé.
    const clubRattachement =
      clubs.filter((c) => c.statut !== "ARCHIVE").find((c) => c.statut === "ANIME") ??
      clubs.find((c) => c.statut !== "ARCHIVE") ??
      null;

    // Affectations indexées par affaire puis par club : boutons
    // Affecter/Retirer du volet Affaires.
    const affectationsParAffaire = new Map<string, typeof affectations>();
    for (const a of affectations) {
      const liste = affectationsParAffaire.get(a.affaireId);
      if (liste) {
        liste.push(a);
      } else {
        affectationsParAffaire.set(a.affaireId, [a]);
      }
    }
    // Affectations croisées : affaires localisées AILLEURS (ou sans
    // dept, R-CLB-5) affectées aux clubs de ce département.
    const croisees = affectations.filter(
      (a) => a.affaire.departement !== code,
    );

    const voisins = voisinsDe(code).join(", ");

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="fiche" />
          <Link className="clb-retour" href="/affaires">
            ← Carte des clubs
          </Link>
          <h1>
            {dept.code} — {dept.nom}{" "}
            <small>fiche département CLB-2 · {dept.region}</small>
          </h1>
          {erreurRetrait ? (
            <BandeauErreurEpemere message={erreurRetrait} />
          ) : null}

          <div className="clb2-grid">
            {/* ----- Volet Clubs ----- */}
            <div className="card">
              <h2>
                Clubs du département ({clubs.length})
                {clubs.length === 0 ? " — terrain vierge" : ""}
              </h2>
              {clubs.map((c) => (
                <div key={c.id} className="clb-frow">
                  <PillStatut statut={c.statut} />
                  <div className="clb-frow-main">
                    <Link href={`/clubs/club/${c.id}`}>
                      <strong>{c.nom}</strong>
                    </Link>
                    <span className="clb-frow-sub">
                      {c.ville ?? "ville ?"} · horizon {c.horizonAnnee ?? "non planifié"}
                      {sessionParClub.has(c.id) ? ` · session ${sessionParClub.get(c.id)}` : ""}
                      {" · "}
                      {nbMembresParClub.get(c.id) ?? 0} membre
                      {(nbMembresParClub.get(c.id) ?? 0) > 1 ? "s" : ""}
                    </span>
                  </div>
                  <Link className="clb-btn-min" href={`/clubs/club/${c.id}`}>
                    Fiche →
                  </Link>
                </div>
              ))}
              <form action={creerClub} className="clb-form">
                <input type="hidden" name="codeDept" value={code} />
                <div className="field">
                  <label htmlFor={`nom-${code}`}>Créer un club</label>
                  <input
                    id={`nom-${code}`}
                    name="nom"
                    placeholder="Club SylvaGreen Corrèze"
                    required
                    minLength={3}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`ville-${code}`}>Ville</label>
                  <input id={`ville-${code}`} name="ville" placeholder="Tulle" />
                </div>
                <div className="field clb-field-mini">
                  <label htmlFor={`horizon-${code}`}>Année visée</label>
                  <select id={`horizon-${code}`} name="horizonAnnee" defaultValue="2027">
                    {HORIZONS.map((annee) => (
                      <option key={annee} value={String(annee)}>
                        {annee}
                      </option>
                    ))}
                  </select>
                </div>
                <button className="btn solid" type="submit">
                  + Créer (PROSPECT)
                </button>
              </form>
            </div>

            {/* ----- Volet Affaires ----- */}
            <div className="card">
              <h2>
                Affaires du département ({affairesDept.length}) —
                affectations aux clubs
              </h2>
              {clubs.length === 0 ? (
                <p className="clb-vide">
                  Créez d&apos;abord un club pour affecter des affaires.
                </p>
              ) : affairesDept.length === 0 ? (
                <p className="clb-vide">
                  Aucune affaire localisée sur ce département — la prospection
                  d&apos;affaires est à mener ici (KPI « clubs sans affaire locale »
                  de la carte).
                </p>
              ) : (
                affairesDept.map((a) => {
                  const affectees = affectationsParAffaire.get(a.id) ?? [];
                  return (
                    <div key={a.id} className="clb-frow">
                      <span className="clb-aff-mark">◆</span>
                      <div className="clb-frow-main">
                        <strong>
                          {a.name}
                          {a.favourite ? <span className="clb-fav"> ★</span> : null}
                        </strong>
                        <span className="clb-frow-sub">
                          {(a.ville ?? "ville ?") +
                            " · " +
                            (a.productType
                              ? TYPE_LABELS[a.productType] ?? a.productType
                              : "type ?") +
                            " · " +
                            (a.credibilityNote !== null
                              ? `★ ${a.credibilityNote}/20`
                              : "non notée")}
                        </span>
                      </div>
                      <div className="clb-frow-acts">
                        {clubs.map((c) => {
                          const la = affectees.filter((x) => x.clubId === c.id);
                          if (la.length === 0) {
                            return (
                              <form key={`af-${a.id}-${c.id}`} action={affecterAffaire}>
                                <input type="hidden" name="clubId" value={c.id} />
                                <input type="hidden" name="affaireId" value={a.id} />
                                <button className="clb-btn-min" type="submit">
                                  + {c.nom.replace("Club SylvaGreen ", "")}
                                </button>
                              </form>
                            );
                          }
                          return la.map((x) => (
                            <span key={`af-${x.id}`} className="clb-frow-act">
                              <PillPortee portee={x.portee} />
                              <form action={retirerAffectation}>
                                <input type="hidden" name="affectationId" value={x.id} />
                                <input
                                  type="hidden"
                                  name="retour"
                                  value={`/clubs/dept/${code}`}
                                />
                                <button className="clb-btn-min retirer" type="submit">
                                  Retirer
                                </button>
                              </form>
                            </span>
                          ));
                        })}
                      </div>
                    </div>
                  );
                })
              )}

              <h2 className="clb-h2-suite">
                Affectations croisées ({croisees.length}) — affaires
                d&apos;ailleurs affectées aux clubs d&apos;ici
              </h2>
              {croisees.length === 0 ? (
                <p className="clb-vide">
                  Aucune affaire hors département n&apos;est affectée aux clubs
                  d&apos;ici. Départements limitrophes : {voisins}.
                </p>
              ) : (
                croisees.map((x) => (
                  <div key={x.id} className="clb-frow">
                    <span className="clb-aff-mark">◆</span>
                    <div className="clb-frow-main">
                      <strong>
                        {x.affaire.name}
                        <span className="clb-frow-sub">
                          {" "}
                          {x.affaire.departement ?? "dept ?"}
                        </span>
                      </strong>
                      <span className="clb-frow-sub">
                        {x.club.nom} ·{" "}
                        {x.affectePar} le{" "}
                        {new Date(x.affecteAt).toLocaleDateString("fr-FR")}
                      </span>
                    </div>
                    <div className="clb-frow-acts">
                      <PillPortee portee={x.portee} />
                      <form action={retirerAffectation}>
                        <input type="hidden" name="affectationId" value={x.id} />
                        <input
                          type="hidden"
                          name="retour"
                          value={`/clubs/dept/${code}`}
                        />
                        <button className="clb-btn-min retirer" type="submit">
                          Retirer
                        </button>
                      </form>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* ----- Volet Joueurs : rattachement C6 (R-CLB-6 à 8) ----- */}
            <div className="card">
              <h2>Joueurs en tampon ({joueursDept.length})</h2>
              {joueursDept.length === 0 ? (
                <p className="clb-vide">
                  Aucun candidat sur ce département — la prospection
                  (balise « Club Investisseur » côté Zoho, flux n°2)
                  alimentera le tampon.
                </p>
              ) : (
                joueursDept.map((j) => {
                  const membre = membreParJoueur.get(j.id);
                  return (
                    <div key={j.id} className="clb-frow">
                      <span className="clb-joueur-mark" />
                      <div className="clb-frow-main">
                        <Link href={`/clubs/joueurs/${j.id}`}>
                          {[j.prenom, j.nom].filter(Boolean).join(" ")}
                        </Link>
                        <span className="clb-frow-sub">
                          {(j.ville ?? "ville ?") + (j.source ? ` · ${j.source}` : "")}
                        </span>
                        <span className={membre ? "clb-row-club" : "clb-row-libre"}>
                          {membre
                            ? `membre de ${membre.club.nom}`
                            : j.statut === "ECARTE"
                              ? "écarté"
                              : "disponible"}
                        </span>
                      </div>
                      <div className="clb-frow-acts">
                        {j.statut === "ECARTE" ? (
                          <form action={restaurerJoueur}>
                            <input type="hidden" name="joueurId" value={j.id} />
                            <button className="clb-btn-min" type="submit">
                              Restaurer
                            </button>
                          </form>
                        ) : membre ? (
                          <>
                            <form action={retirerRattachement}>
                              <input type="hidden" name="membreId" value={membre.id} />
                              <button className="clb-btn-min retirer" type="submit">
                                Retirer du club
                              </button>
                            </form>
                            <form action={ecarterJoueur}>
                              <input type="hidden" name="joueurId" value={j.id} />
                              <button className="clb-btn-min retirer" type="submit">
                                Écarter
                              </button>
                            </form>
                          </>
                        ) : clubRattachement ? (
                          <>
                            <form action={rattacherJoueur}>
                              <input type="hidden" name="joueurId" value={j.id} />
                              <input
                                type="hidden"
                                name="clubId"
                                value={clubRattachement.id}
                              />
                              <button className="clb-btn-min" type="submit">
                                Rattacher à {clubRattachement.nom}
                              </button>
                            </form>
                            <form action={ecarterJoueur}>
                              <input type="hidden" name="joueurId" value={j.id} />
                              <button className="clb-btn-min retirer" type="submit">
                                Écarter
                              </button>
                            </form>
                          </>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
              <p className="clb-note">
                Un joueur est rattaché à un seul club principal (R-CLB-6),
                celui de son département par défaut ; les invitations vers
                d&apos;autres clubs se posent depuis sa fiche ou le tampon
                complet (R-CLB-8, sans envoi d&apos;email avant la brique C10).
                Un joueur écarté n&apos;est jamais supprimé du tampon (R-CLB-7).
              </p>
            </div>
          </div>
        </div>
      </>
    );
  } catch (error) {
    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="fiche" />
          <Link className="clb-retour" href="/affaires">
            ← Carte des clubs
          </Link>
          <h1>
            {dept.code} — {dept.nom} <small>fiche département CLB-2</small>
          </h1>
          <div className="demo-note">
            Base du jeu non joignable — vérifier <b>GAME_DATABASE_URL</b> dans
            le fichier .env (la base SylvaGreen Club doit tourner :
            docker compose up -d du repo sylvagreen-club-v3, port 5433) puis
            relancer npm run dev.
            <br />
            Détail : {String(error).slice(0, 300)}
          </div>
        </div>
      </>
    );
  }
}
