import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import BandeauErreurEpemere from "@/components/bo/BandeauErreurEpemere";
import { departementParCode, porteeEntre } from "@/lib/departements";
import { HORIZONS } from "@/lib/horizons";
import {
  affecterAffaire,
  creerSession,
  modifierClub,
  retirerAffectation,
} from "@/app/clubs/actions";
import {
  affecterAnimateur,
  retirerAnimateurClub,
} from "@/app/clubs/animateurs/actions";

// Fiche club CLB-3 (brique C3, spec clubs v3.1 §9) — vue nationale
// ADMINISTRATEUR (D-CLB0b) : identité et édition du club, affaires
// affectées (tri portée puis note /20), affectation d'une affaire du
// stock, membres (rattachement en C6), sessions et « Nouvelle session »
// avec catalogue pré-rempli depuis les affaires affectées (brique C4) ;
// animateur du club, remplacement et retrait (brique C7, R-CLB-11).

const TYPE_LABELS: Record<string, string> = {
  CREDIT_BAIL: "Crédit-bail",
  CAPITAL: "Capital",
  PRET_PARTICIPATIF: "Participatif",
};

// Fix 15/12 (retour Olivier, crash « Aucune affaire PRÊTE » sur le
// Club Corrèze) : creerSession ne throw plus pour une erreur
// utilisateur (overlay Runtime Error en dev) — elle redirige avec
// ?erreur=<code> et ce bandeau affiche le message et la marche à
// suivre. Le code d'invitation à 6 chiffres de la session
// s'affichera dans la liste « Sessions » dès la création réussie.
const ERREURS_SESSION_BO: Record<string, string> = {
  "nom-court": "Le nom de la session doit faire au moins 3 caractères.",
  "club-introuvable":
    "Club introuvable dans la base du jeu — rechargez la fiche.",
  "club-archive": "Club archivé : il ne reçoit plus de session.",
  "aucune-affaire-prete":
    "Aucune affaire PRÊTE à copier : une session naît du catalogue des affaires affectées complètes. Les affaires « à compléter » listées plus haut doivent d'abord être calibrées dans le stock du jeu (back-office du jeu, onglet Animation → Affaires : type, montant, durée et note /20, puis statut PRÊT) ; revenez ensuite créer la session ici — son code d'invitation à 6 chiffres s'affichera dans la liste « Sessions ».",
  "code-invitation":
    "Impossible de générer un code d'invitation unique : réessayez.",
  "calibrage-invalide":
    "Calibrage invalide : aucune affaire copiable (vérifiez montants et durées côté stock), la session n'a pas été créée.",
  // Fix 22/12 : retrait refusé d'une affaire consommée par une session
  // du club (garde C4 de retirerAffectation) — même bandeau, message
  // explicite au lieu du crash.
  consommee:
    "Affaire consommée par une session du club : le retrait est fermé (l'historique des parties est intangible).",
};

// Tri des affaires affectées : portée (LOCALE < VOISINAGE <
// NATIONALE) puis note /20 décroissante (spec CLB-3).
const PORTEE_ORDRE: Record<string, number> = {
  LOCALE: 0,
  VOISINAGE: 1,
  NATIONALE: 2,
};

function PillPortee({ portee }: { portee: string }) {
  const cls =
    portee === "LOCALE" ? "clb-pill-loc" : portee === "VOISINAGE" ? "clb-pill-vois" : "clb-pill-nat";
  return <span className={`clb-pill ${cls}`}>{portee}</span>;
}

// Statut d'un animateur du tampon (brique C7, R-CLB-11) : même rendu
// que sur les écrans ADM-1/ADM-2.
function PillAnimateur({ statut }: { statut: string }) {
  if (statut === "EN_POSTE") {
    return <span className="clb-pill clb-pill-poste">EN POSTE</span>;
  }
  if (statut === "ECARTE") {
    return <span className="clb-pill clb-pill-eca">ÉCARTÉ</span>;
  }
  return <span className="clb-pill clb-pill-disp">DISPONIBLE</span>;
}

// Affaire PRÊTE au copiage en session (brique C4) : même garde que
// « Simuler dans ce club » côté jeu — une affaire incomplète n'est
// pas copiée dans le catalogue de la session.
function affairePrete(a: {
  status: string;
  productType: string | null;
  targetAmountCents: number | null;
  durationMonths: number | null;
  credibilityNote: number | null;
}): boolean {
  return (
    a.status === "READY" &&
    a.productType !== null &&
    a.targetAmountCents !== null &&
    a.durationMonths !== null &&
    a.credibilityNote !== null
  );
}

export default async function FicheClubPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";

  const { id } = await params;
  const sp = await searchParams;
  const erreurSession =
    typeof sp.erreur === "string"
      ? (ERREURS_SESSION_BO[sp.erreur] ?? null)
      : null;

  try {
    const jeu = prismaJeu();
    const club = await jeu.club.findUnique({ where: { id } });
    if (!club) notFound();

    const [sessions, membres, affectations, stock] = await Promise.all([
      jeu.clubSession.findMany({
        where: { clubId: id },
        orderBy: { createdAt: "desc" },
      }),
      jeu.clubMembre.findMany({
        where: { clubId: id },
        include: { joueur: true },
        orderBy: [{ statut: "asc" }, { role: "asc" }],
      }),
      jeu.clubAffaire.findMany({
        where: { clubId: id },
        include: { affaire: true },
      }),
      jeu.readyDeal.findMany({
        orderBy: [{ departement: "asc" }, { name: "asc" }],
      }),
    ]);

    // Catalogue de chaque session (brique C4) : nombre d'affaires
    // copiées par session, compté en mémoire depuis les Deal.
    const deals = await jeu.deal.findMany({
      where: { sessionId: { in: sessions.map((s) => s.id) } },
      select: { sessionId: true },
    });
    const catalogueParSession = new Map<string, number>();
    for (const d of deals) {
      catalogueParSession.set(
        d.sessionId,
        (catalogueParSession.get(d.sessionId) ?? 0) + 1,
      );
    }

    // Brique C7 (R-CLB-11) : animateur du club + tampon éligible
    // (non écarté) pour l'affectation et le remplacement.
    const [animateur, eligibles] = await Promise.all([
      club.animateurId
        ? jeu.animateurPotentiel.findUnique({
            where: { id: club.animateurId },
          })
        : null,
      jeu.animateurPotentiel.findMany({
        where: { statut: { not: "ECARTE" } },
        orderBy: { nom: "asc" },
      }),
    ]);

    const dept = departementParCode(club.codeDept);

    // Affaires affectées : tri portée puis note (CLB-3).
    const affecteesTriees = [...affectations].sort((a, b) => {
      const pa = PORTEE_ORDRE[a.portee] ?? 3;
      const pb = PORTEE_ORDRE[b.portee] ?? 3;
      if (pa !== pb) return pa - pb;
      return (b.affaire.credibilityNote ?? -1) - (a.affaire.credibilityNote ?? -1);
    });

    // Stock proposé à l'affectation : affaires pas encore affectées à
    // ce club en mode simulation (R-CLB-4), LOCALE d'abord (le select
    // porte la portée calculée R-CLB-1 en préfixe).
    const dejaAffairees = new Set(
      affectations
        .filter((x) => x.mode === "SIMULATION")
        .map((x) => x.affaireId),
    );
    const stockLibre = stock
      .filter((a) => !dejaAffairees.has(a.id))
      .map((a) => ({
        a,
        portee: porteeEntre(club.codeDept, a.departement),
      }))
      .sort((x, y) => {
        const px = PORTEE_ORDRE[x.portee] ?? 3;
        const py = PORTEE_ORDRE[y.portee] ?? 3;
        if (px !== py) return px - py;
        return (y.a.credibilityNote ?? -1) - (x.a.credibilityNote ?? -1);
      });

    const locales = affectations.filter((x) => x.portee === "LOCALE").length;

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="fiche" />
          <Link className="clb-retour" href={`/clubs/dept/${club.codeDept}`}>
            ← Fiche département {club.codeDept}
          </Link>
          <h1>
            {club.nom} <small>fiche club CLB-3 · pilotage administrateur</small>
          </h1>
          {erreurSession ? (
            <BandeauErreurEpemere message={erreurSession} />
          ) : null}

          <div className="clb3-kpis">
            <div className="kpi">
              <div className="lab">Statut</div>
              <div className="val vert">
                {club.statut === "ANIME" ? "ANIMÉ" : club.statut}
              </div>
            </div>
            <div className="kpi">
              <div className="lab">Affaires affectées</div>
              <div className="val">{affectations.length}</div>
            </div>
            <div className="kpi">
              <div className="lab">dont LOCALE</div>
              <div className="val vert">{locales}</div>
            </div>
            <div className="kpi">
              <div className="lab">Membres</div>
              <div className="val">{membres.length}</div>
            </div>
            <div className="kpi">
              <div className="lab">Dernière session</div>
              <div className="val or">
                {sessions.length > 0 ? sessions[0].invitationCode : "—"}
              </div>
            </div>
          </div>

          <div className="clb2-grid">
            {/* ----- Identité + édition ----- */}
            <div className="card">
              <h2>Identité du club</h2>
              <div className="clb-frow">
                <div className="clb-frow-main">
                  <strong>
                    {dept ? `${dept.code} — ${dept.nom}` : club.codeDept}
                  </strong>
                  <span className="clb-frow-sub">{dept?.region ?? "région ?"}</span>
                </div>
              </div>
              <p className="clb-note">
                Maille départementale (R-CLB-1) : LOCALE = même dept,
                VOISINAGE = départements limitrophes, NATIONALE = le reste.
                La portée d&apos;une affectation est toujours recalculée.
              </p>
              <h2 className="clb-h2-suite">Animateur (R-CLB-11)</h2>
              <div className="clb-frow">
                <div className="clb-frow-main">
                  {animateur ? (
                    <>
                      <strong>
                        <Link href={`/clubs/animateurs/${animateur.id}`}>
                          {animateur.nom}
                        </Link>
                      </strong>
                      <span className="clb-frow-sub">
                        {animateur.email}
                        {animateur.disponibilite
                          ? ` · ${animateur.disponibilite}`
                          : ""}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Sans animateur</strong>
                      <span className="clb-frow-sub">
                        club sans animateur, en alerte sur l&apos;écran ADM-1
                      </span>
                    </>
                  )}
                </div>
                {animateur ? (
                  <div className="clb-frow-acts">
                    <PillAnimateur statut={animateur.statut} />
                  </div>
                ) : null}
              </div>
              {club.statut !== "ARCHIVE" && eligibles.length > 0 ? (
                <form action={affecterAnimateur} className="clb-form">
                  <input type="hidden" name="clubId" value={club.id} />
                  <div className="field clb-field-mini">
                    <label htmlFor="anim-club">
                      {animateur
                        ? "Remplacer l'animateur"
                        : "Affecter un animateur"}
                    </label>
                    <select id="anim-club" name="animateurId">
                      {eligibles.map((an) => (
                        <option key={an.id} value={an.id}>
                          {`${an.nom} · ${
                            an.statut === "EN_POSTE" ? "en poste" : "disponible"
                          }${an.codeDept ? ` (${an.codeDept})` : ""}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn solid" type="submit">
                    {animateur ? "Remplacer" : "Affecter"}
                  </button>
                </form>
              ) : null}
              {club.statut !== "ARCHIVE" && animateur ? (
                <form action={retirerAnimateurClub} className="clb-frow-act">
                  <input type="hidden" name="clubId" value={club.id} />
                  <button className="clb-btn-min retirer" type="submit">
                    Retirer l&apos;animateur
                  </button>
                </form>
              ) : null}
              <p className="clb-note">
                R-CLB-11 : UN SEUL animateur par club, choisi dans le tampon
                des animateurs potentiels (onglet Animateurs, ADM-1) ; un
                animateur peut porter plusieurs clubs et le remplacement
                conserve l&apos;historique des sessions (rien n&apos;est
                détruit, la colonne change de valeur). Le login BO animateur
                arrive avec la brique C10.
              </p>
              <form action={modifierClub} className="clb-form">
                <input type="hidden" name="clubId" value={club.id} />
                <input type="hidden" name="codeDept" value={club.codeDept} />
                <div className="field clb-field-mini">
                  <label htmlFor="ville-club">Ville</label>
                  <input
                    id="ville-club"
                    name="ville"
                    defaultValue={club.ville ?? ""}
                    placeholder="Tulle"
                  />
                </div>
                <div className="field clb-field-mini">
                  <label htmlFor="horizon-club">Année visée</label>
                  <select
                    id="horizon-club"
                    name="horizonAnnee"
                    defaultValue={String(club.horizonAnnee ?? 2027)}
                  >
                    {HORIZONS.map((annee) => (
                      <option key={annee} value={String(annee)}>
                        {annee}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field clb-field-mini">
                  <label htmlFor="statut-club">Statut</label>
                  <select id="statut-club" name="statut" defaultValue={club.statut}>
                    <option value="PROSPECT">PROSPECT</option>
                    <option value="ANIME">ANIME</option>
                    <option value="ARCHIVE">ARCHIVE</option>
                  </select>
                </div>
                <button className="btn solid" type="submit">
                  Enregistrer
                </button>
              </form>
            </div>

            {/* ----- Affaires affectées + affectation ----- */}
            <div className="card">
              <h2>Affaires affectées ({affectations.length}) — tri portée puis note</h2>
              {affecteesTriees.length === 0 ? (
                <p className="clb-vide">
                  Aucune affaire affectée — affectez-en une depuis le stock
                  ci-dessous ou depuis la fiche département.
                </p>
              ) : (
                affecteesTriees.map((x) => (
                  <div key={x.id} className="clb-frow">
                    <span className="clb-aff-mark">◆</span>
                    <div className="clb-frow-main">
                      <strong>
                        {x.affaire.name}
                        {x.affaire.favourite ? <span className="clb-fav"> ★</span> : null}
                      </strong>
                      <span className="clb-frow-sub">
                        {(x.affaire.departement ?? "dept ?") +
                          (x.affaire.ville ? ` · ${x.affaire.ville}` : "") +
                          " · " +
                          (x.affaire.productType
                            ? (TYPE_LABELS[x.affaire.productType] ?? x.affaire.productType)
                            : "type ?") +
                          " · " +
                          (x.affaire.credibilityNote !== null
                            ? `★ ${x.affaire.credibilityNote}/20`
                            : "non notée") +
                          " · " +
                          (x.mode === "ACTIF" ? "actif" : "simulation") +
                          ` · ${x.affectePar}`}
                      </span>
                    </div>
                    <div className="clb-frow-acts">
                      <PillPortee portee={x.portee} />
                      {affairePrete(x.affaire) ? (
                        <span className="clb-pill clb-pill-anime">PRÊTE</span>
                      ) : (
                        <span className="clb-pill clb-pill-pros">à compléter</span>
                      )}
                      <form action={retirerAffectation}>
                        <input type="hidden" name="affectationId" value={x.id} />
                        <input
                          type="hidden"
                          name="retour"
                          value={`/clubs/club/${club.id}`}
                        />
                        <button className="clb-btn-min retirer" type="submit">
                          Retirer
                        </button>
                      </form>
                    </div>
                  </div>
                ))
              )}
              {club.statut === "ARCHIVE" ? (
                <p className="clb-note">
                  Club archivé : il ne reçoit plus d&apos;affectation.
                </p>
              ) : stockLibre.length === 0 ? (
                <p className="clb-note">
                  Tout le stock est déjà affecté à ce club (mode simulation).
                </p>
              ) : (
                <form action={affecterAffaire} className="clb-form">
                  <input type="hidden" name="clubId" value={club.id} />
                  <div className="field clb-field-large">
                    <label htmlFor="affaire-club">Affecter une affaire du stock</label>
                    <select id="affaire-club" name="affaireId" required>
                      {stockLibre.map(({ a, portee }) => (
                        <option key={a.id} value={a.id}>
                          {`[${portee}] ${a.name} — ${a.departement ?? "?"}${
                            a.ville ? ` ${a.ville}` : ""
                          } · ${a.credibilityNote !== null ? `★ ${a.credibilityNote}/20` : "non notée"}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn gold" type="submit">
                    + Affecter au club
                  </button>
                </form>
              )}
              <p className="clb-note">
                R-CLB-4 : ré-affecter est sans effet de doublon ; dès
                qu&apos;une session du club a copié l&apos;affaire (brique
                C4), le retrait est refusé — l&apos;historique des parties
                est intangible.
              </p>
            </div>

            {/* ----- Membres + sessions ----- */}
            <div className="card">
              <h2>Membres ({membres.length})</h2>
              {membres.length === 0 ? (
                <p className="clb-vide">
                  Aucun membre — rattacher un joueur du tampon (R-CLB-6 à 8)
                  depuis l&apos;écran CLB-4.
                </p>
              ) : (
                membres.map((m) => (
                  <div key={m.id} className="clb-frow">
                    <span className="clb-joueur-mark" />
                    <div className="clb-frow-main">
                      <strong>
                        {[m.joueur.prenom, m.joueur.nom].filter(Boolean).join(" ")}
                      </strong>
                      <span className="clb-frow-sub">
                        {m.joueur.ville ?? "ville ?"}
                        {` · ${m.role === "ANIMATEUR" ? "animateur" : "membre"}`}
                        {` · ${m.statut}`}
                      </span>
                    </div>
                  </div>
                ))
              )}
              <div className="clb-frow-act">
                <Link
                  className="clb-lien"
                  href={`/clubs/joueurs?dept=${club.codeDept}`}
                >
                  Rattacher un joueur du tampon →
                </Link>
              </div>
              <h2 className="clb-h2-suite">Sessions ({sessions.length})</h2>
              {sessions.length === 0 ? (
                <p className="clb-vide">
                  Aucune session — créez-en une ci-dessous : le catalogue est
                  pré-rempli depuis les affaires affectées PRÊTES (la copie
                  n&apos;est jamais destructive, l&apos;affectation reste).
                </p>
              ) : (
                sessions.map((s) => (
                  <div key={s.id} className="clb-frow">
                    <div className="clb-frow-main">
                      <strong>{s.name}</strong>
                      <span className="clb-frow-sub">
                        {`code ${s.invitationCode} · ${s.isOpen ? "ouverte" : "clôturée"} · ${catalogueParSession.get(s.id) ?? 0} affaire(s) au catalogue`}
                      </span>
                    </div>
                  </div>
                ))
              )}
              {club.statut === "ARCHIVE" ? (
                <p className="clb-note">
                  Club archivé : plus de nouvelle session.
                </p>
              ) : (
                <form action={creerSession} className="clb-form">
                  <input type="hidden" name="clubId" value={club.id} />
                  <div className="field clb-field-mini">
                    <label htmlFor="nom-session">Nouvelle session</label>
                    <input
                      id="nom-session"
                      name="nom"
                      defaultValue={`${club.nom} · Session ${sessions.length + 1}`}
                    />
                  </div>
                  <button className="btn gold" type="submit">
                    Créer (catalogue pré-rempli)
                  </button>
                </form>
              )}
              <p className="clb-note">
                Le code d&apos;invitation à 6 chiffres est affiché ici dès la
                création — son envoi aux membres et la relance arrivent avec
                la brique C10. Seules les affaires affectées PRÊTES sont
                copiées au catalogue ; les affaires « à compléter » restent
                affectées, à compléter côté stock avant une prochaine session.
              </p>
              <p className="clb-note">
                Le joueur rapproché par email joue via son compte Player ; les
                parties jouées restent attachées à son Player, jamais au club.
                Le blocage d&apos;un membre par l&apos;animateur (R-CLB-14) et le
                retrait définitif par l&apos;administrateur arrivent en C6/C10.
              </p>
            </div>
          </div>
        </div>
      </>
    );
  } catch (error) {
    // notFound() doit traverser le catch (club inexistant ≠ base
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
          <ClubsTabs actif="fiche" />
          <Link className="clb-retour" href="/affaires">
            ← Carte des clubs
          </Link>
          <h1>
            Club <small>fiche club CLB-3</small>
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
