import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import { departementParCode, regionDe } from "@/lib/departements";
import BoHeader from "@/components/bo/BoHeader";
import ClubsTabs from "@/components/bo/ClubsTabs";
import {
  annulerInvitation,
  ecarterJoueur,
  inviterJoueur,
  rattacherJoueur,
  restaurerJoueur,
  retirerRattachement,
  validerKycJoueur,
} from "@/app/clubs/joueurs/actions";

// Fiche joueur CLB-5 (brique C6, spec v3.1 §9) : la fiche ADMINISTRATEUR
// d'un candidat du tampon — identité poussée depuis Zoho (flux n°2),
// parcours en 4 étapes (tampon → membre du club → joueur inscrit →
// investisseur identifié), rattachement principal et invitations
// (R-CLB-6 à 8), complétude, barrière du mode actif (R-CLB-10) et
// rapprochement email avec le compte User du jeu (§5) : si un compte
// joueur existe avec le même email, la fiche montre son espace
// investisseur et ses sessions jouées — le BO ne touche JAMAIS ces
// tables du jeu (lecture seule stricte).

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

export default async function FicheJoueurPage({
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
    const joueur = await jeu.joueurPotentiel.findUnique({
      where: { id },
      include: { membres: { include: { club: true } } },
    });
    if (!joueur) notFound();

    // Rapprochement email (§5) : le compte joueur du jeu, sans casse.
    const user = await jeu.user.findFirst({
      where: { email: { equals: joueur.email, mode: "insensitive" } },
    });

    const clubs = await jeu.club.findMany({
      orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
    });
    // Sessions jouées par le compte rapproché (typage explicite : le
    // fallback « pas de compte » est un simple tableau vide).
    type SessionJouee = {
      id: string;
      session: { id: string; name: string; isOpen: boolean };
      _count: { positions: number };
    };
    const memberships: SessionJouee[] = user
      ? await jeu.membership.findMany({
          where: { userId: user.id },
          include: {
            session: { select: { id: true, name: true, isOpen: true } },
            _count: { select: { positions: true } },
          },
          orderBy: { joinedAt: "asc" },
        })
      : [];

    const principal = joueur.membres.find(
      (m) => m.principal && m.statut !== "SORTI" && m.statut !== "BLOQUE",
    );
    const invitations = joueur.membres.filter(
      (m) => !m.principal && m.statut === "INVITE",
    );

    const dept = joueur.codeDept ? departementParCode(joueur.codeDept) : undefined;
    const clubsDept = joueur.codeDept
      ? clubs.filter(
          (c) => c.codeDept === joueur.codeDept && c.statut !== "ARCHIVE",
        )
      : [];
    const clubDefaut = clubsDept.find((c) => c.statut === "ANIME") ?? clubsDept[0] ?? null;
    const dejaPrises = new Set(joueur.membres.map((m) => m.clubId));
    const invitables = clubs.filter(
      (c) => c.statut !== "ARCHIVE" && !dejaPrises.has(c.id),
    );

    const nomComplet = [joueur.prenom, joueur.nom].filter(Boolean).join(" ");
    const regionJoueur = joueur.codeDept ? regionDe(joueur.codeDept) : null;

    // C8 : statut KYC du compte rapproché (R-CLB-10) — la validation
    // SOUMIS → VALIDE est posée par l'administrateur, bouton ci-dessous.
    const kycOk = user?.kycStatut === "VALIDE";
    const kycSoumis = user?.kycStatut === "SOUMIS";
    const kycSoumisLe = user?.kycSoumisAt
      ? new Date(user.kycSoumisAt).toLocaleDateString("fr-FR")
      : null;
    const kycValideLe = user?.kycValideAt
      ? new Date(user.kycValideAt).toLocaleDateString("fr-FR")
      : null;

    const etapes = [
      { n: 1, titre: "Tampon", fait: true, sous: "poussé depuis Zoho" },
      {
        n: 2,
        titre: "Membre du club",
        fait: Boolean(principal),
        sous: principal ? principal.club.nom : clubDefaut ? "club prêt" : "aucun club sur le dept",
      },
      {
        n: 3,
        titre: "Joueur inscrit",
        fait: Boolean(user),
        sous: user ? user.email : "email attendu côté jeu",
      },
      {
        n: 4,
        titre: "Investisseur identifié",
        fait: kycOk,
        sous: !user
          ? "compte joueur attendu"
          : kycOk
            ? `KYC validé le ${kycValideLe}`
            : kycSoumis
              ? "KYC soumis, à valider"
              : "KYC à compléter côté jeu",
      },
    ];

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <ClubsTabs actif="joueurs" />
          <Link className="clb-retour" href="/clubs/joueurs">
            ← Tampon des joueurs
          </Link>
          <h1>
            {nomComplet} <small>fiche joueur CLB-5 · tampon clubs</small>
          </h1>

          <div className="clb5-head">
            <strong>{joueur.email}</strong>
            <PillStatut statut={joueur.statut} />
            {joueur.source && <span className="clb-pill clb-pill-pros">{joueur.source}</span>}
            {dept ? (
              <span className="clb5-head-sub">
                {dept.nom} ({joueur.codeDept}){joueur.ville ? ` · ${joueur.ville}` : ""}
                {regionJoueur ? ` · ${regionJoueur}` : ""}
              </span>
            ) : (
              <span className="clb5-head-sub">sans département — à compléter côté Zoho</span>
            )}
          </div>

          {/* ----- Parcours en 4 étapes ----- */}
          <div className="clb5-stepper">
            {etapes.map((e) => (
              <div key={e.n} className={`clb5-step ${e.fait ? "done" : "todo"}`}>
                <span className="num">{e.n}</span>
                <span>
                  <b>{e.titre}</b>
                  {e.sous}
                </span>
              </div>
            ))}
          </div>

          <div className="clb5-grid">
            {/* ----- Colonne gauche : rattachement aux clubs ----- */}
            <div className="card">
              <h2>Rattachement aux clubs</h2>

              {principal ? (
                <div className="clb-frow">
                  <span className="clb-joueur-mark" />
                  <div className="clb-frow-main">
                    <strong>{principal.club.nom}</strong>
                    <span className="clb-frow-sub">
                      club principal · {principal.club.codeDept} · rattaché le{" "}
                      {new Date(principal.rattacheAt).toLocaleDateString("fr-FR")}
                    </span>
                  </div>
                  <span className="clb-pill clb-pill-aff">PRINCIPAL</span>
                  <form action={retirerRattachement}>
                    <input type="hidden" name="membreId" value={principal.id} />
                    <button className="clb-btn-min retirer" type="submit">
                      Retirer
                    </button>
                  </form>
                </div>
              ) : (
                <div className="clb-frow">
                  <span className="clb-joueur-mark" />
                  <div className="clb-frow-main">
                    <strong>Non rattaché</strong>
                    <span className="clb-frow-sub">
                      {clubDefaut
                        ? `club de son département : ${clubDefaut.nom}`
                        : "aucun club actif sur son département"}
                    </span>
                  </div>
                  {joueur.statut !== "ECARTE" && clubDefaut && (
                    <form action={rattacherJoueur} className="clb-frow-act">
                      <input type="hidden" name="joueurId" value={joueur.id} />
                      {clubsDept.length > 1 ? (
                        <select
                          name="clubId"
                          defaultValue={clubDefaut.id}
                          className="clb-field-mini"
                        >
                          {clubsDept.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nom}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input type="hidden" name="clubId" value={clubDefaut.id} />
                      )}
                      <button className="clb-btn-min" type="submit">
                        Rattacher
                      </button>
                    </form>
                  )}
                </div>
              )}

              {invitations.length > 0 && (
                <>
                  <div className="clb5-zonehead">Invitations en attente (R-CLB-8)</div>
                  {invitations.map((m) => (
                    <div key={m.id} className="clb-frow">
                      <span className="clb-joueur-mark" />
                      <div className="clb-frow-main">
                        <strong>{m.club.nom}</strong>
                        <span className="clb-frow-sub">
                          invitation sans envoi d&apos;email (brique C10)
                        </span>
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

              {joueur.statut !== "ECARTE" && invitables.length > 0 && (
                <>
                  <div className="clb5-zonehead">
                    Inviter dans un autre club (R-CLB-8)
                  </div>
                  {invitables.map((c) => (
                    <div key={c.id} className="clb-frow">
                      <span className="clb-club-dot" />
                      <div className="clb-frow-main">
                        <strong>{c.nom}</strong>
                        <span className="clb-frow-sub">
                          {departementParCode(c.codeDept)?.nom ?? c.codeDept} (
                          {c.codeDept})
                        </span>
                      </div>
                      <form action={inviterJoueur}>
                        <input type="hidden" name="joueurId" value={joueur.id} />
                        <input type="hidden" name="clubId" value={c.id} />
                        <button className="clb-btn-min" type="submit">
                          Inviter
                        </button>
                      </form>
                    </div>
                  ))}
                </>
              )}

              <div className="clb5-zonehead">Sortie du tampon actif</div>
              {joueur.statut === "ECARTE" ? (
                <form action={restaurerJoueur}>
                  <input type="hidden" name="joueurId" value={joueur.id} />
                  <button className="clb-btn-min" type="submit">
                    Restaurer ce joueur (retour DISPONIBLE)
                  </button>
                </form>
              ) : (
                <form action={ecarterJoueur}>
                  <input type="hidden" name="joueurId" value={joueur.id} />
                  <button className="clb-btn-min retirer" type="submit">
                    Écarter ce joueur (statut ECARTE, rattachements retirés)
                  </button>
                </form>
              )}
            </div>

            {/* ----- Colonne droite : complétude, barrière, espace ----- */}
            <div className="card">
              <h2>Complétude du profil</h2>
              <div className="clb-frow">
                <span className={joueur.nom ? "clb5-ok" : "clb5-todo"}>
                  {joueur.nom ? "✓" : "•"} Identité
                </span>
                <span className="clb-frow-sub">{nomComplet}</span>
              </div>
              <div className="clb-frow">
                <span className="clb5-ok">✓ Email</span>
                <span className="clb-frow-sub">{joueur.email}</span>
              </div>
              <div className="clb-frow">
                <span className={dept ? "clb5-ok" : "clb5-todo"}>
                  {dept ? "✓" : "•"} Département
                </span>
                <span className="clb-frow-sub">
                  {dept
                    ? `${dept.nom} (${joueur.codeDept})`
                    : "à compléter côté Zoho (Mailing_Zip), puis re-pousser"}
                </span>
              </div>
              <div className="clb-frow">
                <span className={user?.phone ? "clb5-ok" : "clb5-todo"}>
                  {user?.phone ? "✓" : "•"} Téléphone
                </span>
                <span className="clb-frow-sub">
                  {user?.phone ?? "renseigné à l'inscription du joueur côté jeu"}
                </span>
              </div>
              <div className="clb-frow">
                <span className={kycOk ? "clb5-ok" : "clb5-todo"}>
                  {kycOk ? "✓" : "•"} KYC / IBAN
                </span>
                <span className="clb-frow-sub">
                  {!user
                    ? "compte joueur attendu (rapprochement par email)"
                    : kycOk
                      ? `IBAN validé le ${kycValideLe}`
                      : kycSoumis
                        ? `soumis le ${kycSoumisLe}, en attente de validation`
                        : "IBAN à saisir dans les paramètres du jeu"}
                </span>
                {kycSoumis && (
                  <form action={validerKycJoueur}>
                    <input type="hidden" name="joueurId" value={joueur.id} />
                    <button className="clb-btn-min" type="submit">
                      Valider le KYC
                    </button>
                  </form>
                )}
              </div>

              <div className="clb5-barriere">
                Barrière du mode actif (R-CLB-10, posée en C8) : la bascule du
                club en mode ACTIF exige un KYC validé pour chaque membre. Ce
                joueur :{" "}
                {kycOk
                  ? "KYC validé, condition d&apos;identification remplie."
                  : kycSoumis
                    ? "KYC soumis, à valider ci-dessus."
                    : user
                      ? "KYC à compléter dans ses paramètres côté jeu."
                      : "compte joueur à créer (inscription côté jeu)."}
              </div>

              <div className="clb5-zonehead">Espace investisseur</div>
              {user ? (
                <div className="clb-frow">
                  <span className="clb-joueur-mark" />
                  <div className="clb-frow-main">
                    <strong>
                      ESPACE CRÉÉ — {user.firstName} {user.lastName}
                    </strong>
                    <span className="clb-frow-sub">
                      {user.email} · rôle {user.role} · inscrit le{" "}
                      {new Date(user.createdAt).toLocaleDateString("fr-FR")}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="clb-frow">
                  <span className="clb-joueur-mark" />
                  <div className="clb-frow-main">
                    <strong>ESPACE ATTENDU</strong>
                    <span className="clb-frow-sub">
                      le compte joueur sera créé à l&apos;inscription côté jeu,
                      rapproché par email
                    </span>
                  </div>
                  <button className="clb-btn-min" type="button" disabled
                    title="L'envoi d'emails arrive avec la brique C10 (invitations et relances)">
                    Email de relance
                  </button>
                </div>
              )}

              <div className="clb5-zonehead">Sessions jouées</div>
              {memberships.length === 0 ? (
                <p className="clb-vide">
                  {user
                    ? "Aucune session jouée pour l'instant."
                    : "Sessions visibles dès que le compte joueur existera côté jeu (rapprochement par email)."}
                </p>
              ) : (
                memberships.map((m) => (
                  <div key={m.id} className="clb-frow">
                    <span className="clb-joueur-mark" />
                    <div className="clb-frow-main">
                      <strong>{m.session.name}</strong>
                      <span className="clb-frow-sub">
                        {m.session.isOpen ? "session ouverte" : "session close"} ·{" "}
                        {m._count.positions} position
                        {m._count.positions > 1 ? "s" : ""} jouée
                        {m._count.positions > 1 ? "s" : ""}
                      </span>
                    </div>
                  </div>
                ))
              )}

              <div className="clb5-zonehead">Vitrine régionale</div>
              <p className="clb5-vitrine">
                {regionJoueur
                  ? `Région ${regionJoueur} — la vitrine régionale CLB-V (brique C8, livrée côté jeu) affiche à ce joueur les clubs de sa région depuis la page Vitrine du front-office.`
                  : "Région inconnue (département à compléter côté Zoho) — la vitrine régionale CLB-V est livrée côté jeu (page Vitrine du front-office)."}
              </p>
            </div>
          </div>

          <p className="clb-note">
            R-CLB-7 : un joueur écarté n&apos;est JAMAIS supprimé du tampon —
            sa fiche et sa clé Zoho restent intangibles, seul le statut change.
            R-CLB-8 : les invitations ne posent qu&apos;un statut INVITE dans le
            club cible, l&apos;envoi d&apos;emails arrive avec la brique C10.
          </p>
        </div>
      </>
    );
  } catch (error) {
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
          <ClubsTabs actif="joueurs" />
          <Link className="clb-retour" href="/clubs/joueurs">
            ← Tampon des joueurs
          </Link>
          <h1>
            Fiche joueur <small>écran CLB-5</small>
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
