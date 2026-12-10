import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode, regionDe } from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import JoueursKpis from "@/components/bo/JoueursKpis";
import {
  ecarterJoueur,
  ecarterSelection,
  inviterJoueur,
  rattacherJoueur,
  rattacherSelection,
  restaurerJoueur,
  retirerRattachement,
} from "@/app/clubs/joueurs/actions";

// Tampon des joueurs, écran CLB-4 (brique C6, spec v3.1 §9) : la liste
// ADMINISTRATEUR de tous les candidats joueurs poussés depuis Zoho
// (flux n°2, balise « Club Investisseur »), avec leur rattachement aux
// clubs (R-CLB-6 à 8). Le tampon vit dans la base du jeu (C1) ; les
// écritures passent par les actions serveur de ./actions.
//
// Chaque ligne porte son propre form (champ caché cible + select du
// club) : en React 19, un bouton formAction={fn} NE PEUT PAS porter
// de name (React l'écrase pour encoder l'action). Les cases cochées
// s'associent au form des actions groupées par l'attribut HTML
// form="clb4-selection" (form propriétaire hors de la table).

const STATUT_LABELS: Record<string, string> = {
  DISPONIBLE: "DISPONIBLE",
  AFFECTE: "AFFECTÉ",
  ECARTE: "ÉCARTÉ",
};

function PillStatut({ statut }: { statut: string }) {
  const cls =
    statut === "AFFECTE"
      ? "clb-pill-aff"
      : statut === "ECARTE"
        ? "clb-pill-eca"
        : "clb-pill-disp";
  return (
    <span className={`clb-pill ${cls}`}>{STATUT_LABELS[statut] ?? statut}</span>
  );
}

export default async function JoueursPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";

  try {
    const jeu = prismaJeu();
    const [joueurs, membres, clubs, users] = await Promise.all([
      jeu.joueurPotentiel.findMany({
        orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
      }),
      jeu.clubMembre.findMany({ include: { club: true } }),
      jeu.club.findMany({ orderBy: [{ codeDept: "asc" }, { nom: "asc" }] }),
      // C8 : comptes du jeu pour le statut KYC (rapprochement email).
      jeu.user.findMany({ select: { email: true, kycStatut: true } }),
    ]);

    // C8 : statut KYC par joueur (rapprochement email, §5) — la
    // validation SOUMIS → VALIDE se pose sur la fiche CLB-5.
    const kycParEmail = new Map<string, string>();
    for (const u of users) kycParEmail.set(u.email.toLowerCase(), u.kycStatut);

    // Index mémoire (le tampon reste petit : la prospection alimente
    // quelques dizaines de lignes au plus) : membres par joueur, clubs
    // par département.
    const membresParJoueur = new Map<string, typeof membres>();
    for (const m of membres) {
      const arr: typeof membres = membresParJoueur.get(m.joueurId) ?? [];
      arr.push(m);
      membresParJoueur.set(m.joueurId, arr);
    }
    const principalDe = (joueurId: string) =>
      (membresParJoueur.get(joueurId) ?? []).find(
        (m) => m.principal && m.statut !== "SORTI" && m.statut !== "BLOQUE",
      );
    const invitationsDe = (joueurId: string) =>
      (membresParJoueur.get(joueurId) ?? []).filter(
        (m) => !m.principal && m.statut === "INVITE",
      );

    const clubsParDept = new Map<string, typeof clubs>();
    for (const c of clubs) {
      const arr: typeof clubs = clubsParDept.get(c.codeDept) ?? [];
      arr.push(c);
      clubsParDept.set(c.codeDept, arr);
    }
    const clubsActifsDe = (codeDept: string | null) =>
      codeDept
        ? (clubsParDept.get(codeDept) ?? []).filter((c) => c.statut !== "ARCHIVE")
        : [];

    // KPI du tampon complet (non filtré).
    const kpiMembres = joueurs.filter((j) => principalDe(j.id)).length;
    const kpiInvitations = membres.filter(
      (m) => !m.principal && m.statut === "INVITE",
    ).length;
    const kpiKyc = joueurs.filter(
      (j) => kycParEmail.get(j.email.toLowerCase()) === "VALIDE",
    ).length;
    const kpiDisponibles = joueurs.filter(
      (j) => j.statut !== "ECARTE" && !principalDe(j.id),
    ).length;

    // Filtres (GET) : département, région, source, statut.
    const params = await searchParams;
    const fDept = typeof params.dept === "string" ? params.dept : "";
    const fRegion = typeof params.region === "string" ? params.region : "";
    const fSource = typeof params.source === "string" ? params.source : "";
    const fStatut = typeof params.statut === "string" ? params.statut : "";

    const visibles = joueurs.filter((j) => {
      if (fDept && j.codeDept !== fDept) return false;
      if (fRegion && (!j.codeDept || regionDe(j.codeDept) !== fRegion)) return false;
      if (fSource && j.source !== fSource) return false;
      if (fStatut && j.statut !== fStatut) return false;
      return true;
    });

    // Options des filtres, issues du tampon réellement présent (les
    // type guards retirent les null de codeDept / source, optionnels).
    const depts = [
      ...new Set(
        joueurs
          .map((j) => j.codeDept)
          .filter((d): d is string => Boolean(d)),
      ),
    ].sort();
    const regions = [
      ...new Set(depts.map((d) => regionDe(d)).filter((r): r is string => Boolean(r))),
    ].sort();
    const sources = [
      ...new Set(
        joueurs
          .map((j) => j.source)
          .filter((src): src is string => Boolean(src)),
      ),
    ].sort();

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="joueurs" />
          <h1>
            Tampon des joueurs{" "}
            <small>
              écran CLB-4 — candidats « Club Investisseur » poussés depuis Zoho
              (flux n°2)
            </small>
          </h1>

          <JoueursKpis
            tampon={joueurs.length}
            disponibles={kpiDisponibles}
            membres={kpiMembres}
            invitations={kpiInvitations}
            kyc={kpiKyc}
          />

          <form className="clb4-bar" action="/clubs/joueurs" method="get">
            <select name="dept" defaultValue={fDept}>
              <option value="">Tous départements</option>
              {depts.map((d) => (
                <option key={d} value={d}>
                  {departementParCode(d)?.nom ?? d} ({d})
                </option>
              ))}
            </select>
            <select name="region" defaultValue={fRegion}>
              <option value="">Toutes régions</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select name="source" defaultValue={fSource}>
              <option value="">Toutes sources</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select name="statut" defaultValue={fStatut}>
              <option value="">Tous statuts</option>
              <option value="DISPONIBLE">Disponible</option>
              <option value="AFFECTE">Affecté</option>
              <option value="ECARTE">Écarté</option>
            </select>
            <button className="btn" type="submit">
              Filtrer
            </button>
            <Link className="clb-lien" href="/clubs/joueurs">
              Réinitialiser
            </Link>
          </form>

          {joueurs.length === 0 ? (
            <div className="card">
              <p className="clb-vide">
                Le tampon est vide — la prospection alimente les candidats
                (balise « Club Investisseur » côté Zoho) puis le bouton
                « Envoyer les investisseurs au jeu » du tampon Zoho les pousse ici.
              </p>
            </div>
          ) : (
            <div>
              <div className="card">
                <table className="clb4-table">
                  <thead>
                    <tr>
                      <th />
                      <th>Joueur</th>
                      <th>Département</th>
                      <th>Ville</th>
                      <th>Source</th>
                      <th>Statut</th>
                      <th>Club</th>
                      <th>KYC</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((j) => {
                      const dept = j.codeDept ? departementParCode(j.codeDept) : undefined;
                      const clubsDept = clubsActifsDe(j.codeDept);
                      const clubDefaut =
                        clubsDept.find((c) => c.statut === "ANIME") ??
                        clubsDept[0] ??
                        null;
                      const principal = principalDe(j.id);
                      const invits = invitationsDe(j.id);
                      const kyc = kycParEmail.get(j.email.toLowerCase()) ?? null;
                      return (
                        <tr key={j.id}>
                          <td>
                            {j.statut !== "ECARTE" && (
                              <input
                                type="checkbox"
                                name="ids"
                                value={j.id}
                                form="clb4-selection"
                              />
                            )}
                          </td>
                          <td>
                            <Link href={`/clubs/joueurs/${j.id}`}>
                              {[j.prenom, j.nom].filter(Boolean).join(" ")}
                            </Link>
                            <span className="clb4-sub">{j.email}</span>
                          </td>
                          <td>
                            {dept ? (
                              `${dept.nom} (${j.codeDept})`
                            ) : (
                              <span className="clb4-na">sans dept</span>
                            )}
                          </td>
                          <td>{j.ville ?? "—"}</td>
                          <td>{j.source ?? "—"}</td>
                          <td>
                            <PillStatut statut={j.statut} />
                          </td>
                          <td>
                            {principal ? (
                              <>
                                {principal.club.nom}
                                {invits.length > 0 && (
                                  <span className="clb4-sub">
                                    {invits.length} invitation
                                    {invits.length > 1 ? "s" : ""} en attente
                                  </span>
                                )}
                              </>
                            ) : invits.length > 0 ? (
                              `${invits.length} invitation${invits.length > 1 ? "s" : ""} en attente`
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>
                            {kyc === "VALIDE" ? (
                              <span className="clb-pill clb-pill-aff">
                                VALIDÉ
                              </span>
                            ) : kyc === "SOUMIS" ? (
                              <span className="clb-pill clb-pill-inv">
                                SOUMIS
                              </span>
                            ) : kyc ? (
                              <span className="clb4-na">à compléter</span>
                            ) : (
                              <span className="clb4-na">—</span>
                            )}
                          </td>
                          <td className="clb4-acts">
                            <form>
                              <input type="hidden" name="cible" value={j.id} />
                              {j.statut === "ECARTE" ? (
                                <button
                                  type="submit"
                                  formAction={restaurerJoueur}
                                  className="clb-btn-min"
                                >
                                  Restaurer
                                </button>
                              ) : (
                                <>
                                  {clubsDept.length > 1 && (
                                    <select
                                      name={`club_${j.id}`}
                                      defaultValue={clubDefaut?.id}
                                      className="clb-field-mini"
                                    >
                                      {clubsDept.map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.nom}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  {principal ? (
                                    <>
                                      <input
                                        type="hidden"
                                        name="membreId"
                                        value={principal.id}
                                      />
                                      <button
                                        type="submit"
                                        formAction={retirerRattachement}
                                        className="clb-btn-min retirer"
                                      >
                                        Retirer
                                      </button>
                                    </>
                                  ) : clubDefaut ? (
                                    <button
                                      type="submit"
                                      formAction={rattacherJoueur}
                                      className="clb-btn-min"
                                    >
                                      Rattacher
                                    </button>
                                  ) : (
                                    <span className="clb4-na">
                                      sans dept — compléter Zoho
                                    </span>
                                  )}
                                  {clubsDept.length > 1 && (
                                    <button
                                      type="submit"
                                      formAction={inviterJoueur}
                                      className="clb-btn-min"
                                    >
                                      Inviter
                                    </button>
                                  )}
                                  <button
                                    type="submit"
                                    formAction={ecarterJoueur}
                                    className="clb-btn-min retirer"
                                  >
                                    Écarter
                                  </button>
                                </>
                              )}
                            </form>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {visibles.length === 0 && (
                  <p className="clb-vide">
                    Aucun joueur ne correspond à ces filtres — les réinitialiser
                    pour voir tout le tampon.
                  </p>
                )}
              </div>
              <form id="clb4-selection" action={rattacherSelection}>
                <div className="clb4-bulk">
                  <button type="submit" className="btn">
                    Rattacher la sélection (club de son département)
                  </button>
                  <button
                    type="submit"
                    formAction={ecarterSelection}
                    className="clb-btn-min retirer"
                  >
                    Écarter la sélection
                  </button>
                </div>
              </form>
            </div>
          )}

          <p className="clb-note">
            Rattachement : un club principal par joueur, club de son
            département par défaut (R-CLB-6) ; l&apos;invitation ouvre un autre
            club sans envoi d&apos;email (R-CLB-8, brique C10) ; Écarter retire
            les rattachements SANS jamais supprimer la fiche du tampon
            (R-CLB-7). Un joueur sans département se complète côté Zoho puis
            re-pousse par le bouton d&apos;envoi. La colonne KYC reflète le
            statut du compte rapproché par email (C8) : l&apos;administrateur
            valide la transition SOUMIS → VALIDE depuis la fiche joueur
            CLB-5 (barrière du mode actif R-CLB-10).
          </p>
        </div>
      </>
    );
  } catch (error) {
    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="joueurs" />
          <h1>
            Tampon des joueurs <small>écran CLB-4</small>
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
