import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode } from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import {
  basculerMode,
  consignerRelance,
  genererCodeAnimateur,
  genererCodeClub,
  reactiverMembre,
} from "@/app/administrateur/actions";

// Brique C10b (spec clubs v3.1 §12) : écran « Administrateur » — la
// console de pilotage du jeu, côté BO Zoho :
//   - codes d'activation des clubs : GÉNÉRATION et RÉGÉNÉRATION
//     (R-CLB-12, uniques, 6 caractères sans ambigus) — le joueur les
//     saisit sur sa vitrine, l'animateur ne fait que les LIRE ;
//   - codes animateurs personnels : le login « Mon club » (C10a) ;
//   - traçabilité de chaque utilisation d'un code (ClubActivationUsage,
//     réussie ou refusée — R-CLB-12) ;
//   - espaces joueurs : ESPACE CRÉÉ / ESPACE ATTENDU (rapprochement
//     email tampon ↔ comptes User du jeu) + relances consignées AU
//     JOURNAL (l'envoi réel arrive avec la brique T1) ;
//   - réactivation des membres bloqués (R-CLB-14 : SEUL l'admin) ;
//   - bascule minimale simulation / actif (GameConfig « mode », la
//     mécanique du mode actif arrive avec la brique T).
// Les tables clubs vivent dans la base du jeu (prismaJeu, D-CLB0b) ;
// le journal des relances et le mode vivent dans la base du BO.

const RESULTAT_LABELS: Record<string, string> = {
  MEMBRE: "MEMBRE",
  INVITE: "INVITÉ",
  REFUSE: "REFUSÉ",
};

export default async function AdministrateurPage() {
  const session = await auth();
  if (!session) redirect("/login");

  try {
    const jeu = prismaJeu();
    const [
      clubs,
      animateurs,
      usages,
      bloques,
      joueurs,
      users,
      relances,
      config,
      roles,
    ] = await Promise.all([
      jeu.club.findMany({ orderBy: [{ codeDept: "asc" }, { nom: "asc" }] }),
      jeu.animateurPotentiel.findMany({
        orderBy: [{ statut: "asc" }, { nom: "asc" }],
      }),
      jeu.clubActivationUsage.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      jeu.clubMembre.findMany({
        where: { statut: "BLOQUE" },
        include: { club: true, joueur: true },
        orderBy: { bloqueAt: "desc" },
      }),
      jeu.joueurPotentiel.findMany({
        where: { statut: { not: "ECARTE" } },
        orderBy: { nom: "asc" },
      }),
      jeu.user.findMany({ select: { email: true, role: true } }),
      prisma.auditLog.findMany({
        where: { action: "RELANCE_ESPACE" },
        orderBy: { at: "desc" },
        take: 10,
      }),
      prisma.gameConfig.findUnique({ where: { key: "mode" } }),
      jeu.user.groupBy({ by: ["role"], _count: { role: true } }),
    ]);

    const clubParId = new Map(clubs.map((c) => [c.id, c] as const));
    const emailsJeu = new Set(users.map((u) => u.email.toLowerCase()));
    const mode = config?.value ?? "SIMULATION";

    // Espaces : un joueur du tampon dont l'email a un compte User côté
    // jeu = ESPACE CRÉÉ ; sinon ESPACE ATTENDU (à relancer).
    const espaces = joueurs.map((j) => ({
      ...j,
      espace: emailsJeu.has(j.email.toLowerCase()) ? "CRÉÉ" : "ATTENDU",
    }));
    const nbAttendus = espaces.filter((e) => e.espace === "ATTENDU").length;

    return (
      <>
        <BoHeader who={session.user?.name ?? "Administrateur"} />
        <div className="bo-frame">
          <h1>
            Administrateur{" "}
            <small>codes d&apos;activation, espaces et pilotage du jeu</small>
          </h1>

          {/* --- Mode du jeu (bascule minimale) --- */}
          <section className="clb-sect">
            <h2 className="clb-h">Mode du jeu</h2>
            <div className="clb-frow">
              <div className="clb-frow-main">
                <span
                  className={
                    "clb-pill " + (mode === "ACTIF" ? "clb-pill-aff" : "clb-pill-disp")
                  }
                >
                  {mode}
                </span>
                <span className="clb-frow-sub">
                  {mode === "SIMULATION"
                    ? "les souscriptions restent pédagogiques (0 €)"
                    : "mode actif — les mécanismes réels arrivent avec la brique T"}
                </span>
              </div>
              <div className="clb-frow-acts">
                <form action={basculerMode}>
                  <button
                    className={"btn " + (mode === "SIMULATION" ? "danger" : "solid")}
                    type="submit"
                  >
                    {mode === "SIMULATION"
                      ? "Passer en mode ACTIF"
                      : "Revenir en mode SIMULATION"}
                  </button>
                </form>
              </div>
            </div>
            <p className="clb-note">
              Bascule déclarative : elle pose la référence du mode (table
              GameConfig, base du BO) ; aucun mécanisme réel ne s&apos;en
              déclenche avant la brique T.
            </p>
          </section>

          {/* --- Codes d'activation des clubs (R-CLB-12) --- */}
          <section className="clb-sect">
            <h2 className="clb-h">Codes d&apos;activation des clubs</h2>
            {clubs.length === 0 ? (
              <p className="clb-vide">Aucun club dans la base du jeu.</p>
            ) : (
              clubs.map((c) => (
                <div className="clb-frow" key={c.id}>
                  <div className="clb-frow-main">
                    <b>{c.nom}</b>
                    <span className="clb-frow-sub">
                      {departementParCode(c.codeDept)?.nom ?? c.codeDept}
                      {c.activationCode ? (
                        <>
                          {" · code "}
                          <b>{c.activationCode}</b>
                        </>
                      ) : " · pas encore de code"}
                    </span>
                  </div>
                  <div className="clb-frow-acts">
                    <form action={genererCodeClub}>
                      <input type="hidden" name="clubId" value={c.id} />
                      <button className="btn solid" type="submit">
                        {c.activationCode ? "Régénérer" : "Générer"}
                      </button>
                    </form>
                  </div>
                </div>
              ))
            )}
            <p className="clb-note">
              Un code unique par club, 6 caractères sans ambigus (R-CLB-12) :
              à communiquer aux joueurs du département, qui le saisissent sur
              leur vitrine. Sa régénération invalide l&apos;ancien code ; les
              utilisations restent tracées ci-dessous.
            </p>
          </section>

          {/* --- Codes animateurs (login « Mon club », C10a) --- */}
          <section className="clb-sect">
            <h2 className="clb-h">Codes animateurs — «&nbsp;Mon club&nbsp;»</h2>
            {animateurs.filter((a) => a.statut !== "ECARTE").length === 0 ? (
              <p className="clb-vide">
                Aucun animateur disponible dans le tampon.
              </p>
            ) : (
              animateurs
                .filter((a) => a.statut !== "ECARTE")
                .map((a) => (
                  <div className="clb-frow" key={a.id}>
                    <div className="clb-frow-main">
                      <b>{a.nom}</b>
                      <span className="clb-frow-sub">
                        {a.email}
                        {a.codeAnimateur ? (
                          <>
                            {" · code "}
                            <b>{a.codeAnimateur}</b>
                          </>
                        ) : " · pas encore de code"}
                      </span>
                    </div>
                    <div className="clb-frow-acts">
                      <form action={genererCodeAnimateur}>
                        <input type="hidden" name="animateurId" value={a.id} />
                        <button className="btn solid" type="submit">
                          {a.codeAnimateur ? "Régénérer" : "Générer"}
                        </button>
                      </form>
                    </div>
                  </div>
                ))
            )}
            <p className="clb-note">
              Le code animateur se donne À LA MAIN (téléphone, courrier) avec
              l&apos;email : c&apos;est le login du back-office « Mon club » du
              jeu (écran ANIM-1).
            </p>
          </section>

          {/* --- Traçabilité des activations (R-CLB-12) --- */}
          <section className="clb-sect">
            <h2 className="clb-h">Traçabilité des activations</h2>
            {usages.length === 0 ? (
              <p className="clb-vide">
                Aucune activation de code pour le moment.
              </p>
            ) : (
              usages.map((u) => {
                const club = u.clubId ? clubParId.get(u.clubId) : null;
                return (
                  <div className="clb-frow" key={u.id}>
                    <div className="clb-frow-main">
                      <b>{u.code}</b>
                      <span className="clb-frow-sub">
                        {u.createdAt.toLocaleDateString("fr-FR")} ·{" "}
                        {u.email}
                        {club ? ` · ${club.nom}` : " · code inconnu"}
                        {u.motif ? ` — ${u.motif}` : ""}
                      </span>
                    </div>
                    <div className="clb-frow-acts">
                      <span
                        className={
                          "clb-pill " +
                          (u.resultat === "MEMBRE"
                            ? "clb-pill-aff"
                            : u.resultat === "REFUSE"
                              ? "clb-pill-eca"
                              : "clb-pill-inv")
                        }
                      >
                        {RESULTAT_LABELS[u.resultat] ?? u.resultat}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          {/* --- Espaces joueurs et relances --- */}
          <section className="clb-sect">
            <h2 className="clb-h">
              Espaces joueurs et relances ({nbAttendus} en attente)
            </h2>
            {espaces.length === 0 ? (
              <p className="clb-vide">Le tampon de joueurs est vide.</p>
            ) : (
              espaces.map((j) => (
                <div className="clb-frow" key={j.id}>
                  <div className="clb-frow-main">
                    <b>{j.nom}</b>
                    <span className="clb-frow-sub">{j.email}</span>
                  </div>
                  <div className="clb-frow-acts">
                    <span
                      className={
                        "clb-pill " +
                        (j.espace === "CRÉÉ" ? "clb-pill-poste" : "clb-pill-disp")
                      }
                    >
                      ESPACE {j.espace}
                    </span>
                    {j.espace === "ATTENDU" ? (
                      <form action={consignerRelance}>
                        <input type="hidden" name="email" value={j.email} />
                        <button className="btn gold" type="submit">
                          Consigner une relance
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            {relances.length > 0 ? (
              <>
                <h2 className="clb-h">Dernières relances consignées</h2>
                {relances.map((r) => (
                  <div className="clb-frow" key={r.id}>
                    <div className="clb-frow-main">
                      <b>{(r.meta as { email?: string })?.email ?? "—"}</b>
                      <span className="clb-frow-sub">
                        relancé le {r.at.toLocaleDateString("fr-FR")} par{" "}
                        {r.actor} — envoi réel avec la brique T1
                      </span>
                    </div>
                  </div>
                ))}
              </>
            ) : null}
            <p className="clb-note">
              Espace CRÉÉ = le joueur s&apos;est déjà connecté au jeu (compte
              User par email) ; Espace ATTENDU = le rattachement est poussé
              mais le joueur n&apos;est pas encore entré. La relance est
              consignée AU JOURNAL ; l&apos;envoi réel des emails arrive avec
              la brique T1.
            </p>
          </section>

          {/* --- Membres bloqués (R-CLB-14) --- */}
          <section className="clb-sect">
            <h2 className="clb-h">Membres bloqués ({bloques.length})</h2>
            {bloques.length === 0 ? (
              <p className="clb-vide">Aucun membre bloqué.</p>
            ) : (
              bloques.map((m) => (
                <div className="clb-frow" key={m.id}>
                  <div className="clb-frow-main">
                    <b>{m.joueur.nom}</b>
                    <span className="clb-frow-sub">
                      {m.club.nom}
                      {m.bloqueMotif ? ` — motif : ${m.bloqueMotif}` : ""}
                      {m.bloqueAt
                        ? ` · bloqué le ${m.bloqueAt.toLocaleDateString("fr-FR")}`
                        : ""}
                    </span>
                  </div>
                  <div className="clb-frow-acts">
                    <form action={reactiverMembre}>
                      <input type="hidden" name="membreId" value={m.id} />
                      <button className="btn solid" type="submit">
                        Réactiver
                      </button>
                    </form>
                  </div>
                </div>
              ))
            )}
            <p className="clb-note">
              Seul l&apos;administrateur réactive un membre bloqué (R-CLB-14) ;
              le motif du blocage reste tracé dans la ligne du membre.
            </p>
          </section>

          {/* --- Comptes du jeu (lecture) --- */}
          <section className="clb-sect">
            <h2 className="clb-h">Comptes du jeu</h2>
            {roles.map((r) => (
              <div className="clb-frow" key={r.role}>
                <div className="clb-frow-main">
                  <b>{r.role}</b>
                  <span className="clb-frow-sub">
                    {r._count.role} compte{r._count.role > 1 ? "s" : ""}
                  </span>
                </div>
              </div>
            ))}
            <p className="clb-note">
              Hiérarchie cible (spec v3.1) : administrateur (ce back-office)
              → animateurs (« Mon club » dans le jeu) → joueurs. Les comptes
              naissent côté jeu (inscription par code de session, login
              animateur) ; cet écran ne fait que les compter.
            </p>
          </section>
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
            <b>Base du jeu injoignable.</b> L&apos;écran Administrateur lit la
            base du jeu (GAME_DATABASE_URL) : vérifiez que la variable est
            posée et que la base est lancée.
          </div>
        </div>
      </>
    );
  }
}
