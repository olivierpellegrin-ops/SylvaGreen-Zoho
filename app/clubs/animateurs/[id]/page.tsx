import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode, regionDe } from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import {
  affecterAnimateur,
  ecarterAnimateur,
  restaurerAnimateur,
  retirerAnimateurClub,
} from "@/app/clubs/animateurs/actions";

// Fiche animateur ADM-2 (brique C7, spec clubs v3.1 §8bis, R-CLB-11,
// D-CLB3) : identité du candidat, clubs animés (avec, pour chacun, la
// dernière session et son code d'invitation : c'est l'état des parties
// vu du pilote), affectation à un club libre, retrait club par club,
// écarter / restaurer (JAMAIS de suppression). Le code d'ACTIVATION du
// club (§8-ter) et la connexion au BO animateur arrivent avec la
// brique C10 — l'email du tampon en est déjà le login futur.

function PillStatutAnimateur({ statut }: { statut: string }) {
  if (statut === "EN_POSTE") {
    return <span className="clb-pill clb-pill-poste">EN POSTE</span>;
  }
  if (statut === "ECARTE") {
    return <span className="clb-pill clb-pill-eca">ÉCARTÉ</span>;
  }
  return <span className="clb-pill clb-pill-disp">DISPONIBLE</span>;
}

export default async function FicheAnimateurPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";

  const { id } = await params;

  try {
    const jeu = prismaJeu();
    const animateur = await jeu.animateurPotentiel.findUnique({
      where: { id },
    });
    if (!animateur) notFound();

    const [clubsAnimes, clubsLibres] = await Promise.all([
      jeu.club.findMany({
        where: { animateurId: id },
        orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
        include: { sessions: { orderBy: { createdAt: "desc" } } },
      }),
      jeu.club.findMany({
        where: { statut: { not: "ARCHIVE" }, animateurId: null },
        orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
        select: { id: true, nom: true, codeDept: true },
      }),
    ]);

    const dept =
      animateur.codeDept !== null
        ? departementParCode(animateur.codeDept)
        : null;

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="animateurs" />
          <Link className="clb-retour" href="/clubs/animateurs">
            ← Tampon des animateurs
          </Link>
          <h1>
            {animateur.nom}
            {animateur.prenom ? ` ${animateur.prenom}` : ""}{" "}
            <small>fiche animateur ADM-2 · pilotage administrateur</small>
          </h1>

          <div className="clb3-kpis">
            <div className="kpi">
              <div className="lab">Statut</div>
              <div className="val">
                <PillStatutAnimateur statut={animateur.statut} />
              </div>
            </div>
            <div className="kpi">
              <div className="lab">Clubs animés</div>
              <div className="val">{clubsAnimes.length}</div>
            </div>
            <div className="kpi">
              <div className="lab">Territoire</div>
              <div className="val or">
                {dept ? `${dept.code} ${dept.nom}` : "non précisé"}
              </div>
            </div>
            <div className="kpi">
              <div className="lab">Disponibilité</div>
              <div className="val">
                {animateur.disponibilite ?? "non précisée"}
              </div>
            </div>
          </div>

          <div className="clb2-grid">
            {/* ----- Identité + écarter/restaurer ----- */}
            <div className="card">
              <h2>Identité du candidat</h2>
              <div className="clb-frow">
                <div className="clb-frow-main">
                  <strong>
                    {animateur.nom}
                    {animateur.prenom ? ` ${animateur.prenom}` : ""}
                  </strong>
                  <span className="clb-frow-sub">
                    {animateur.email}
                    {dept
                      ? ` · ${dept.code} ${dept.nom} (${regionDe(animateur.codeDept ?? "") ?? "région ?"})`
                      : " · territoire non précisé"}
                  </span>
                </div>
                <div className="clb-frow-acts">
                  {animateur.statut === "ECARTE" ? (
                    <form action={restaurerAnimateur}>
                      <input
                        type="hidden"
                        name="animateurId"
                        value={animateur.id}
                      />
                      <button className="clb-btn-min" type="submit">
                        Restaurer
                      </button>
                    </form>
                  ) : (
                    <form action={ecarterAnimateur}>
                      <input
                        type="hidden"
                        name="animateurId"
                        value={animateur.id}
                      />
                      <button className="clb-btn-min retirer" type="submit">
                        Écarter
                      </button>
                    </form>
                  )}
                </div>
              </div>
              <p className="clb-note">
                L&apos;email est le login du futur BO animateur (brique C10) ;
                le flux Zoho n°3 (balise « Animateur Club ») alimente ce
                tampon depuis l&apos;onglet Envoi. R-CLB-11 : la fiche est JAMAIS supprimée —
                écarter pose ECARTE sans toucher aux clubs animés
                (l&apos;administrateur les remplace explicitement).
              </p>
            </div>

            {/* ----- Clubs animés + affectation ----- */}
            <div className="card">
              <h2>Clubs animés ({clubsAnimes.length})</h2>
              {clubsAnimes.length === 0 ? (
                <p className="clb-vide">
                  Aucun club animé pour l&apos;instant
                  {animateur.statut === "ECARTE"
                    ? " (animateur écarté)"
                    : ""}
                  .
                </p>
              ) : (
                clubsAnimes.map((c) => {
                  const derniere = c.sessions[0] ?? null;
                  return (
                    <div key={c.id} className="clb-frow">
                      <div className="clb-frow-main">
                        <Link href={`/clubs/club/${c.id}`}>{c.nom}</Link>
                        <span className="clb-frow-sub">
                          {`${c.codeDept} ${departementParCode(c.codeDept)?.nom ?? ""}`}
                          {" · "}
                          {derniere
                            ? `dernière session : ${derniere.name} · code ${derniere.invitationCode} · ${derniere.isOpen ? "ouverte" : "clôturée"}`
                            : "aucune session"}
                        </span>
                      </div>
                      <div className="clb-frow-acts">
                        <form action={retirerAnimateurClub}>
                          <input type="hidden" name="clubId" value={c.id} />
                          <button
                            className="clb-btn-min retirer"
                            type="submit"
                          >
                            Retirer du club
                          </button>
                        </form>
                      </div>
                    </div>
                  );
                })
              )}
              {animateur.statut !== "ECARTE" && clubsLibres.length > 0 ? (
                <form action={affecterAnimateur} className="clb-form">
                  <input
                    type="hidden"
                    name="animateurId"
                    value={animateur.id}
                  />
                  <div className="field clb-field-mini">
                    <label htmlFor="club-anim-2">
                      {clubsAnimes.length > 0
                        ? "Animer un autre club"
                        : "Affecter à un club"}
                    </label>
                    <select id="club-anim-2" name="clubId" required>
                      {clubsLibres.map((c) => (
                        <option key={c.id} value={c.id}>
                          {`${c.nom} (${c.codeDept})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn gold" type="submit">
                    Affecter au club
                  </button>
                </form>
              ) : animateur.statut === "ECARTE" ? (
                <p className="clb-note">
                  Animateur écarté : le restaurer avant toute affectation.
                </p>
              ) : (
                <p className="clb-note">
                  Aucun club actif sans animateur à pourvoir.
                </p>
              )}
              <p className="clb-note">
                R-CLB-11 : un seul animateur par club, un animateur peut en
                porter plusieurs. Le retrait laisse le club « sans animateur »
                (alerte ADM-1) ; le code d&apos;activation du club et la
                connexion BO animateur arrivent avec la brique C10.
              </p>
            </div>
          </div>
        </div>
      </>
    );
  } catch (error) {
    // notFound() doit traverser le catch (animateur inexistant ≠ base
    // non joignable) : l'erreur Next porte le digest NEXT_NOT_FOUND.
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      String((error as { digest?: unknown }).digest).startsWith("NEXT_NOT_FOUND")
    ) {
      throw error;
    }
    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="animateurs" />
          <Link className="clb-retour" href="/clubs/animateurs">
            ← Tampon des animateurs
          </Link>
          <h1>
            Animateur <small>fiche animateur ADM-2</small>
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
