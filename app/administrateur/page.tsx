import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode } from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import {
  basculerMode,
  genererCodeAnimateur,
  genererCodeClub,
  reactiverMembre,
} from "@/app/administrateur/actions";
import RelanceForm from "./RelanceForm";

// Brique C10b + finitions 12/12 (retour Olivier) : écran
// « Administrateur » — la console de pilotage du jeu, en ONGLETS pour
// tenir le régime nominal (20 clubs, 30 animateurs, 150 joueurs) :
// Clubs (codes d'activation R-CLB-12 + traçabilité), Animateurs (codes
// personnels « Mon club »), Joueurs (espaces CRÉÉ/ATTENDU + relances à
// états), Membres bloqués (réactivation R-CLB-14), Compte jeu (mode +
// rôles). Chaque onglet est un lien GET ?tab= : la page ne charge QUE
// les listes de l'onglet demandé (une fonction async par onglet, les
// types sont inférés des requêtes elles-mêmes). Les lignes sont en
// GRILLE — nom · info élargie · état · action — le nom de famille
// D'ABORD (base du tri), le prénom juste après ; l'état (ESPACE…,
// code, statut) se lit AVANT le bouton, jamais caché dessous.

const ONGLETS: { id: string; label: string }[] = [
  { id: "clubs", label: "Clubs" },
  { id: "animateurs", label: "Animateurs" },
  { id: "joueurs", label: "Joueurs" },
  { id: "bloques", label: "Membres bloqués" },
  { id: "compte", label: "Compte jeu" },
];

const RESULTAT_LABELS: Record<string, string> = {
  MEMBRE: "MEMBRE",
  INVITE: "INVITÉ",
  REFUSE: "REFUSÉ",
};

function statutClub(statut: string): string {
  if (statut === "ANIME") return "animé";
  if (statut === "ARCHIVE") return "archivé";
  return "prospect";
}

export default async function AdministrateurPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");

  const params = await searchParams;
  const tab = ONGLETS.some((o) => o.id === params.tab)
    ? (params.tab as string)
    : "clubs";

  // --- Un onglet = une fonction async locale : seules les listes de
  // l'onglet demandé sont chargées, et chaque type s'infère seul. ---

  async function OngletClubs() {
    const jeu = prismaJeu();
    const [clubs, usages] = await Promise.all([
      jeu.club.findMany({ orderBy: [{ codeDept: "asc" }, { nom: "asc" }] }),
      jeu.clubActivationUsage.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);
    const clubParId = new Map(clubs.map((c) => [c.id, c] as const));
    return (
      <>
        <section className="clb-sect">
          <h2 className="clb-h">
            Codes d&apos;activation des clubs ({clubs.length})
          </h2>
          {clubs.length === 0 ? (
            <p className="clb-vide">Aucun club dans la base du jeu.</p>
          ) : (
            clubs.map((c) => (
              <div className="adm-row" key={c.id}>
                <div className="adm-nom">
                  <b>{c.nom}</b>
                </div>
                <div className="adm-info">
                  {departementParCode(c.codeDept)?.nom ?? c.codeDept}
                  {c.ville ? ` · ${c.ville}` : ""} · {statutClub(c.statut)}
                </div>
                <div>
                  {c.activationCode ? (
                    <span className="clb-pill clb-pill-anime">
                      {c.activationCode}
                    </span>
                  ) : (
                    <span className="clb-pill clb-pill-pros">sans code</span>
                  )}
                </div>
                <form action={genererCodeClub}>
                  <input type="hidden" name="clubId" value={c.id} />
                  <button className="btn solid" type="submit">
                    {c.activationCode ? "Régénérer" : "Générer"}
                  </button>
                </form>
              </div>
            ))
          )}
          <p className="clb-note">
            Un code unique par club, 6 caractères sans ambigus (R-CLB-12) :
            le joueur le saisit sur sa vitrine. Sa régénération invalide
            l&apos;ancien code ; les utilisations restent tracées
            ci-dessous.
          </p>
        </section>

        <section className="clb-sect">
          <h2 className="clb-h">
            Traçabilité des activations ({usages.length})
          </h2>
          {usages.length === 0 ? (
            <p className="clb-vide">
              Aucune activation de code pour le moment.
            </p>
          ) : (
            usages.map((u) => {
              const club = u.clubId ? clubParId.get(u.clubId) : null;
              return (
                <div className="adm-row" key={u.id}>
                  <div className="adm-nom">
                    <b>{u.code}</b>
                  </div>
                  <div className="adm-info">
                    {u.createdAt.toLocaleDateString("fr-FR")} · {u.email}
                    {club ? ` · ${club.nom}` : " · code inconnu"}
                    {u.motif ? ` — ${u.motif}` : ""}
                  </div>
                  <div>
                    <span
                      className={
                        "clb-pill " +
                        (u.resultat === "MEMBRE"
                          ? "clb-pill-anime"
                          : u.resultat === "REFUSE"
                            ? "clb-pill-eca"
                            : "clb-pill-inv")
                      }
                    >
                      {RESULTAT_LABELS[u.resultat] ?? u.resultat}
                    </span>
                  </div>
                  <div />
                </div>
              );
            })
          )}
        </section>
      </>
    );
  }

  async function OngletAnimateurs() {
    const jeu = prismaJeu();
    const animateurs = await jeu.animateurPotentiel.findMany({
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    });
    return (
      <section className="clb-sect">
        <h2 className="clb-h">
          Codes animateurs «&nbsp;Mon club&nbsp;» ({animateurs.length})
        </h2>
        {animateurs.length === 0 ? (
          <p className="clb-vide">
            Aucun animateur dans le tampon : synchronisez le flux n°3.
          </p>
        ) : (
          animateurs.map((a) => (
            <div className="adm-row" key={a.id}>
              <div className="adm-nom">
                <b>{a.nom}</b>
                {a.prenom ? ` ${a.prenom}` : ""}
              </div>
              <div className="adm-info">
                {a.email}
                {a.codeDept
                  ? ` · ${departementParCode(a.codeDept)?.nom ?? a.codeDept}`
                  : ""}
                {a.disponibilite ? ` · ${a.disponibilite}` : ""}
                {" · "}
                {a.codeAnimateur ? (
                  <>
                    code <b>{a.codeAnimateur}</b>
                  </>
                ) : (
                  "pas encore de code"
                )}
              </div>
              <div>
                {a.statut === "EN_POSTE" ? (
                  <span className="clb-pill clb-pill-anime">EN POSTE</span>
                ) : a.statut === "ECARTE" ? (
                  <span className="clb-pill clb-pill-eca">ÉCARTÉ</span>
                ) : (
                  <span className="clb-pill clb-pill-disp">DISPONIBLE</span>
                )}
              </div>
              {a.statut === "ECARTE" ? (
                <div />
              ) : (
                <form action={genererCodeAnimateur}>
                  <input type="hidden" name="animateurId" value={a.id} />
                  <button className="btn solid" type="submit">
                    {a.codeAnimateur ? "Régénérer" : "Générer"}
                  </button>
                </form>
              )}
            </div>
          ))
        )}
        <p className="clb-note">
          Le code animateur se donne À LA MAIN avec l&apos;email : c&apos;est
          le login du back-office « Mon club » du jeu (écran ANIM-1). Un
          animateur écarté ne peut plus s&apos;y connecter.
        </p>
      </section>
    );
  }

  async function OngletJoueurs() {
    const jeu = prismaJeu();
    const [joueurs, membres, users, relances] = await Promise.all([
      jeu.joueurPotentiel.findMany({
        where: { statut: { not: "ECARTE" } },
        orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      }),
      jeu.clubMembre.findMany({ include: { club: true } }),
      jeu.user.findMany({ select: { email: true } }),
      prisma.auditLog.findMany({
        where: { action: "RELANCE_ESPACE" },
        orderBy: { at: "desc" },
        take: 10,
      }),
    ]);
    const emailsJeu = new Set(users.map((u) => u.email.toLowerCase()));
    const clubPrincipalDe = (joueurId: string) =>
      membres.find(
        (m) =>
          m.joueurId === joueurId &&
          m.principal &&
          m.statut !== "SORTI" &&
          m.statut !== "BLOQUE",
      );
    return (
      <>
        <section className="clb-sect">
          <h2 className="clb-h">Espaces joueurs ({joueurs.length})</h2>
          {joueurs.length === 0 ? (
            <p className="clb-vide">
              Le tampon de joueurs est vide : synchronisez le flux n°2.
            </p>
          ) : (
            joueurs.map((j) => {
              const principal = clubPrincipalDe(j.id);
              const espace = emailsJeu.has(j.email.toLowerCase())
                ? "CRÉÉ"
                : "ATTENDU";
              return (
                <div className="adm-row" key={j.id}>
                  <div className="adm-nom">
                    <b>{j.nom}</b>
                    {j.prenom ? ` ${j.prenom}` : ""}
                  </div>
                  <div className="adm-info">
                    {j.email}
                    {j.codeDept
                      ? ` · ${departementParCode(j.codeDept)?.nom ?? j.codeDept}`
                      : " · département à compléter"}
                    {principal ? ` · ${principal.club.nom}` : " · sans club"}
                  </div>
                  <div>
                    {espace === "CRÉÉ" ? (
                      <span className="clb-pill clb-pill-anime">
                        ESPACE CRÉÉ
                      </span>
                    ) : (
                      <span className="clb-pill clb-pill-pros">
                        ESPACE ATTENDU
                      </span>
                    )}
                  </div>
                  {espace === "ATTENDU" ? (
                    <RelanceForm email={j.email} />
                  ) : (
                    <div />
                  )}
                </div>
              );
            })
          )}
          <p className="clb-note">
            Espace CRÉÉ = le joueur s&apos;est déjà connecté au jeu (compte
            User par email) ; ESPACE ATTENDU = le rattachement est poussé
            mais le joueur n&apos;est pas entré. La relance est consignée AU
            JOURNAL ; l&apos;envoi réel des emails arrive avec la brique T1.
          </p>
        </section>

        {relances.length > 0 ? (
          <section className="clb-sect">
            <h2 className="clb-h">
              Dernières relances consignées ({relances.length})
            </h2>
            {relances.map((r) => (
              <div className="adm-row" key={r.id}>
                <div className="adm-nom">
                  <b>{(r.meta as { email?: string })?.email ?? "—"}</b>
                </div>
                <div className="adm-info">
                  relancé le {r.at.toLocaleDateString("fr-FR")} par {r.actor}{" "}
                  — envoi réel avec la brique T1
                </div>
                <div />
                <div />
              </div>
            ))}
          </section>
        ) : null}
      </>
    );
  }

  async function OngletBloques() {
    const jeu = prismaJeu();
    const bloques = await jeu.clubMembre.findMany({
      where: { statut: "BLOQUE" },
      include: { club: true, joueur: true },
      orderBy: { bloqueAt: "desc" },
    });
    return (
      <section className="clb-sect">
        <h2 className="clb-h">Membres bloqués ({bloques.length})</h2>
        {bloques.length === 0 ? (
          <p className="clb-vide">Aucun membre bloqué.</p>
        ) : (
          bloques.map((m) => (
            <div className="adm-row" key={m.id}>
              <div className="adm-nom">
                <b>{m.joueur.nom}</b>
                {m.joueur.prenom ? ` ${m.joueur.prenom}` : ""}
              </div>
              <div className="adm-info">
                {m.club.nom}
                {m.bloqueMotif ? ` — motif : ${m.bloqueMotif}` : ""}
                {m.bloqueAt
                  ? ` · bloqué le ${m.bloqueAt.toLocaleDateString("fr-FR")}`
                  : ""}
                {m.bloquePar ? ` par ${m.bloquePar}` : ""}
              </div>
              <div>
                <span className="clb-pill clb-pill-eca">BLOQUÉ</span>
              </div>
              <form action={reactiverMembre}>
                <input type="hidden" name="membreId" value={m.id} />
                <button className="btn solid" type="submit">
                  Réactiver
                </button>
              </form>
            </div>
          ))
        )}
        <p className="clb-note">
          Seul l&apos;administrateur réactive un membre bloqué (R-CLB-14) ;
          le motif du blocage reste tracé dans la ligne du membre.
        </p>
      </section>
    );
  }

  async function OngletCompte() {
    const jeu = prismaJeu();
    const [config, roles] = await Promise.all([
      prisma.gameConfig.findUnique({ where: { key: "mode" } }),
      jeu.user.groupBy({ by: ["role"], _count: { role: true } }),
    ]);
    const mode = config?.value ?? "SIMULATION";
    return (
      <>
        <section className="clb-sect">
          <h2 className="clb-h">Mode du jeu</h2>
          <div className="adm-row">
            <div className="adm-nom">
              <b>Mode courant</b>
            </div>
            <div className="adm-info">
              {mode === "SIMULATION"
                ? "les souscriptions restent pédagogiques (0 €)"
                : "mode actif — les mécanismes réels arrivent avec la brique T"}
            </div>
            <div>
              <span
                className={
                  "clb-pill " +
                  (mode === "ACTIF" ? "clb-pill-anime" : "clb-pill-disp")
                }
              >
                {mode}
              </span>
            </div>
            <form action={basculerMode}>
              <button
                className={
                  "btn " + (mode === "SIMULATION" ? "danger" : "solid")
                }
                type="submit"
              >
                {mode === "SIMULATION"
                  ? "Passer en mode ACTIF"
                  : "Revenir en mode SIMULATION"}
              </button>
            </form>
          </div>
          <p className="clb-note">
            Bascule déclarative : elle pose la référence du mode (table
            GameConfig, base du BO) ; aucun mécanisme réel ne s&apos;en
            déclenche avant la brique T.
          </p>
        </section>

        <section className="clb-sect">
          <h2 className="clb-h">Comptes du jeu</h2>
          {roles.length === 0 ? (
            <p className="clb-vide">Aucun compte dans le jeu.</p>
          ) : (
            roles.map((r) => (
              <div className="adm-row" key={r.role}>
                <div className="adm-nom">
                  <b>{r.role}</b>
                </div>
                <div className="adm-info">
                  {r._count.role} compte{r._count.role > 1 ? "s" : ""}
                </div>
                <div />
                <div />
              </div>
            ))
          )}
          <p className="clb-note">
            Hiérarchie cible (spec v3.1) : administrateur (ce back-office) →
            animateurs (« Mon club » dans le jeu) → joueurs. Les comptes
            naissent côté jeu (inscription par code de session, login
            animateur) ; cet écran ne fait que les compter.
          </p>
        </section>
      </>
    );
  }

  try {
    return (
      <>
        <BoHeader who={session.user?.name ?? "Administrateur"} />
        <div className="bo-frame">
          <h1>
            Administrateur{" "}
            <small>codes d&apos;activation, espaces et pilotage du jeu</small>
          </h1>

          <nav className="clb-subtabs" aria-label="Sections administrateur">
            {ONGLETS.map((o) => (
              <Link
                key={o.id}
                href={`/administrateur?tab=${o.id}`}
                className={o.id === tab ? "actif" : undefined}
              >
                {o.label}
              </Link>
            ))}
          </nav>

          {tab === "clubs" ? await OngletClubs() : null}
          {tab === "animateurs" ? await OngletAnimateurs() : null}
          {tab === "joueurs" ? await OngletJoueurs() : null}
          {tab === "bloques" ? await OngletBloques() : null}
          {tab === "compte" ? await OngletCompte() : null}
        </div>
      </>
    );
  } catch {
    return (
      <>
        <BoHeader who={session.user?.name ?? "Administrateur"} />
        <div className="bo-frame">
          <h1>
            Administrateur <small>codes d&apos;activation et pilotage</small>
          </h1>
          <div className="adm-note">
            <b>Base du jeu injoignable.</b> L&apos;écran Administrateur lit
            la base du jeu (GAME_DATABASE_URL) : vérifiez que la variable est
            posée et que la base est lancée.
          </div>
        </div>
      </>
    );
  }
}
