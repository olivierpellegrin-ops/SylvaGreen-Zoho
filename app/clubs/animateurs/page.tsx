import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import {
  DEPARTEMENTS,
  departementParCode,
  regionDe,
} from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import { affecterAnimateur, creerAnimateur } from "@/app/clubs/animateurs/actions";

// Écran ADM-1 (brique C7, spec clubs v3.1 §8bis, R-CLB-11, D-CLB3) : le
// tampon des ANIMATEURS POTENTIELS — une ligne par candidat (nom, email
// = login du futur BO animateur, territoire, nombre de clubs animés,
// statut, disponibilité), l'alerte des clubs actifs SANS animateur,
// l'affectation à un club et la saisie manuelle (§8bis). Le flux Zoho
// n°3 (balise « Animateur Club », livré en C9) alimente ce tampon depuis
// l'écran Envoi (idempotence zohoContactId). La fiche
// détaillée ADM-2 est un détour depuis chaque ligne.

function PillStatutAnimateur({ statut }: { statut: string }) {
  if (statut === "EN_POSTE") {
    return <span className="clb-pill clb-pill-poste">EN POSTE</span>;
  }
  if (statut === "ECARTE") {
    return <span className="clb-pill clb-pill-eca">ÉCARTÉ</span>;
  }
  return <span className="clb-pill clb-pill-disp">DISPONIBLE</span>;
}

export default async function AnimateursPage() {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";

  try {
    const jeu = prismaJeu();
    const [animateurs, clubs] = await Promise.all([
      jeu.animateurPotentiel.findMany({ orderBy: [{ nom: "asc" }, { prenom: "asc" }] }),
      jeu.club.findMany({
        orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
        select: {
          id: true,
          nom: true,
          codeDept: true,
          statut: true,
          animateurId: true,
        },
      }),
    ]);

    // Clubs animés par animateur (calcul mémoire : R-CLB-11, un
    // animateur peut porter plusieurs clubs).
    const clubsAnimes = new Map<string, number>();
    for (const c of clubs) {
      if (c.animateurId) {
        clubsAnimes.set(
          c.animateurId,
          (clubsAnimes.get(c.animateurId) ?? 0) + 1,
        );
      }
    }
    // Alerte R-CLB-11 : les clubs actifs sans animateur.
    const sansAnimateur = clubs.filter(
      (c) => c.statut !== "ARCHIVE" && c.animateurId === null,
    );

    const enPoste = animateurs.filter((a) => a.statut === "EN_POSTE").length;
    const ecartes = animateurs.filter((a) => a.statut === "ECARTE").length;
    const affectables = animateurs.filter((a) => a.statut !== "ECARTE");

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="animateurs" />
          <h1>
            Animateurs{" "}
            <small>écran ADM-1 · tampon des animateurs potentiels (§8bis)</small>
          </h1>

          <div className="clb3-kpis">
            <div className="kpi">
              <div className="lab">Animateurs</div>
              <div className="val">{animateurs.length}</div>
            </div>
            <div className="kpi">
              <div className="lab">En poste</div>
              <div className="val vert">{enPoste}</div>
            </div>
            <div className="kpi">
              <div className="lab">Disponibles</div>
              <div className="val or">{affectables.length - enPoste}</div>
            </div>
            <div className="kpi">
              <div className="lab">Écartés</div>
              <div className="val">{ecartes}</div>
            </div>
            <div className="kpi">
              <div className="lab">Clubs sans animateur</div>
              <div className={sansAnimateur.length > 0 ? "val" : "val vert"}>
                {sansAnimateur.length}
              </div>
            </div>
          </div>

          {sansAnimateur.length > 0 && (
            <div className="demo-note">
              <b>Alerte R-CLB-11 :</b> {sansAnimateur.length} club(s) actif(s)
              sans animateur, à pourvoir depuis les fiches clubs ou le
              formulaire ci-dessous :{" "}
              {sansAnimateur.map((c, i) => (
                <span key={c.id}>
                  {i > 0 ? ", " : ""}
                  <Link href={`/clubs/club/${c.id}`}>{c.nom}</Link>
                </span>
              ))}
              .
            </div>
          )}

          <div className="card">
            <h2>Tampon des animateurs ({animateurs.length})</h2>
            {animateurs.length === 0 ? (
              <p className="clb-vide">
                Aucun animateur dans le tampon — créez le premier candidat
                ci-dessous (saisie manuelle, §8bis).
              </p>
            ) : (
              animateurs.map((a) => {
                const dept =
                  a.codeDept !== null ? departementParCode(a.codeDept) : null;
                return (
                  <div key={a.id} className="clb-frow">
                    <div className="clb-frow-main">
                      <Link href={`/clubs/animateurs/${a.id}`}>
                        {a.nom}
                        {a.prenom ? ` ${a.prenom}` : ""}
                      </Link>
                      <span className="clb-frow-sub">
                        {a.email}
                        {dept
                          ? ` · ${dept.code} ${dept.nom} (${regionDe(a.codeDept ?? "") ?? "région ?"})`
                          : " · territoire ?"}
                        {` · ${clubsAnimes.get(a.id) ?? 0} club(s) animé(s)`}
                        {a.disponibilite ? ` · ${a.disponibilite}` : ""}
                      </span>
                    </div>
                    <div className="clb-frow-acts">
                      <PillStatutAnimateur statut={a.statut} />
                    </div>
                  </div>
                );
              })
            )}
            <p className="clb-note">
              R-CLB-11 : un animateur est JAMAIS supprimé — « Écarter » pose
              ECARTE (la fiche reste pour la traçabilité, depuis ADM-2),
              « Restaurer » ramène DISPONIBLE. Le statut EN POSTE est
              automatique : l&apos;animateur anime au moins un club.
            </p>
          </div>

          {affectables.length > 0 && sansAnimateur.length > 0 && (
            <div className="card">
              <h2>Affecter un animateur à un club</h2>
              <form action={affecterAnimateur} className="clb-form">
                <div className="field clb-field-mini">
                  <label htmlFor="anim-affect">Animateur</label>
                  <select id="anim-affect" name="animateurId" required>
                    {affectables.map((a) => (
                      <option key={a.id} value={a.id}>
                        {`${a.nom}${a.prenom ? ` ${a.prenom}` : ""} · ${a.statut}${a.codeDept ? ` (${a.codeDept})` : ""}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field clb-field-mini">
                  <label htmlFor="club-affect">Club sans animateur</label>
                  <select id="club-affect" name="clubId" required>
                    {sansAnimateur.map((c) => (
                      <option key={c.id} value={c.id}>
                        {`${c.nom} (${c.codeDept})`}
                      </option>
                    ))}
                  </select>
                </div>
                <button className="btn gold" type="submit">
                  Affecter
                </button>
              </form>
              <p className="clb-note">
                UN SEUL animateur par club : ce formulaire ne propose que les
                clubs sans animateur. Le remplacement d&apos;un animateur en
                poste se fait depuis la fiche club ou ADM-2 (la colonne change
                de valeur, l&apos;historique des sessions reste intact).
              </p>
            </div>
          )}

          <div className="card">
            <h2>Nouvel animateur (saisie manuelle)</h2>
            <form action={creerAnimateur} className="clb-form">
              <div className="field clb-field-mini">
                <label htmlFor="anim-nom">Nom</label>
                <input id="anim-nom" name="nom" placeholder="Nom du candidat" required />
              </div>
              <div className="field clb-field-mini">
                <label htmlFor="anim-email">Email (login BO animateur, C10)</label>
                <input
                  id="anim-email"
                  name="email"
                  type="email"
                  placeholder="animateur@exemple.fr"
                  required
                />
              </div>
              <div className="field clb-field-mini">
                <label htmlFor="anim-dept">Département</label>
                <select id="anim-dept" name="codeDept" defaultValue="">
                  <option value="">(non précisé)</option>
                  {DEPARTEMENTS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {`${d.code} ${d.nom}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field clb-field-mini">
                <label htmlFor="anim-dispo">Disponibilité</label>
                <input
                  id="anim-dispo"
                  name="disponibilite"
                  placeholder="soirées, week-end…"
                />
              </div>
              <button className="btn solid" type="submit">
                Créer l&apos;animateur
              </button>
            </form>
            <p className="clb-note">
              L&apos;email est le login du futur BO animateur (brique C10) :
              unique dès la saisie. Le flux Zoho n°3 (balise « Animateur
              Club ») alimente ce tampon depuis l&apos;onglet Envoi, en
              idempotence sur zohoContactId ; la saisie manuelle reste
              possible pour les candidats hors CRM.
            </p>
          </div>
        </div>
      </>
    );
  } catch (error) {
    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="animateurs" />
          <h1>
            Animateurs <small>écran ADM-1</small>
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
