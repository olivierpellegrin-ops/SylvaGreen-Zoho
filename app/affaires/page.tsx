import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prismaJeu } from "@/lib/dbJeu";
import BoHeader from "@/components/bo/BoHeader";
import CarteClubs, {
  type CarteAffaireItem,
  type CarteAffectationItem,
  type CarteClubItem,
  type CarteJoueurItem,
} from "@/components/bo/CarteClubs";

// Accueil du back-office (maquette « BO Zoho fusionné avec la carte »,
// v3.1bis) : l'écran d'accueil EST la carte des clubs CLB-1 — carte de
// France par département avec marqueurs clubs / affaires / joueurs,
// segments Mode et Horizon, KPIs de pilotage. Les données sont lues
// DIRECTEMENT dans la base Prisma du jeu (second client de la même
// base, aucune sync) : clubs, stock d'affaires géolocalisé, tampon de
// joueurs et affectations.
//
// L'ancien accueil BOA-1 (dernières affaires du tampon + actions
// rapides) est remplacé par la fusion v3.1 : ses compteurs vivent dans
// la bande AffairesMetrics du flux affaires, sa liste dans le
// sous-onglet Tampon Zoho.

export default async function AccueilPage() {
  const session = await auth();
  if (!session) redirect("/login");
  const who = session.user?.name ?? "Administrateur";

  try {
    const jeu = prismaJeu();
    const [clubs, affaires, joueurs, affectations, membres, sessionsLiees] =
      await Promise.all([
        jeu.club.findMany({
          orderBy: [{ codeDept: "asc" }, { nom: "asc" }],
        }),
        jeu.readyDeal.findMany({
          orderBy: { pushedAt: "desc" },
        }),
        jeu.joueurPotentiel.findMany({
          orderBy: [{ nom: "asc" }, { prenom: "asc" }],
        }),
        jeu.clubAffaire.findMany(),
        jeu.clubMembre.findMany(),
        jeu.clubSession.findMany({
          where: { clubId: { not: null } },
          select: { clubId: true, invitationCode: true },
        }),
      ]);

    // Session de jeu déjà rattachée au club (clubId posé sur la
    // ClubSession), affichée dans le panneau département.
    const sessionParClub = new Map<string, string>();
    for (const s of sessionsLiees) {
      if (s.clubId !== null) {
        sessionParClub.set(s.clubId, s.invitationCode);
      }
    }

    // Club de rattachement de chaque joueur (ClubMembre actif, ni
    // SORTI ni BLOQUE — R-CLB-14).
    const clubParId = new Map(clubs.map((c) => [c.id, c]));
    const clubNomParJoueur = new Map<string, string>();
    for (const m of membres) {
      if (m.statut === "SORTI" || m.statut === "BLOQUE") continue;
      const club = clubParId.get(m.clubId);
      if (club) {
        clubNomParJoueur.set(m.joueurId, club.nom);
      }
    }

    const carteClubs: CarteClubItem[] = clubs.map((c) => ({
      id: c.id,
      nom: c.nom,
      codeDept: c.codeDept,
      ville: c.ville ?? "—",
      statut: c.statut,
      horizonAnnee: c.horizonAnnee ?? 2027,
      sessionCode: sessionParClub.get(c.id) ?? null,
    }));

    const carteAffaires: CarteAffaireItem[] = affaires.map((a) => ({
      id: a.id,
      name: a.name,
      departement: a.departement,
      ville: a.ville,
      productType: a.productType,
      credibilityNote: a.credibilityNote,
      favourite: a.favourite,
    }));

    const carteJoueurs: CarteJoueurItem[] = joueurs.map((j) => ({
      id: j.id,
      nomComplet: [j.prenom, j.nom].filter(Boolean).join(" "),
      codeDept: j.codeDept,
      ville: j.ville,
      source: j.source,
      statut: j.statut,
      clubNom: clubNomParJoueur.get(j.id) ?? null,
    }));

    const carteAffectations: CarteAffectationItem[] = affectations.map((a) => ({
      clubId: a.clubId,
      affaireId: a.affaireId,
      mode: a.mode,
      portee: a.portee,
    }));

    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <h1>
            Accueil <small>carte des clubs CLB-1 — session administrateur</small>
          </h1>
          <CarteClubs
            clubs={carteClubs}
            affaires={carteAffaires}
            joueurs={carteJoueurs}
            affectations={carteAffectations}
          />
        </div>
      </>
    );
  } catch (error) {
    return (
      <>
        <BoHeader who={who} />
        <div className="bo-frame">
          <h1>
            Accueil <small>carte des clubs CLB-1 — session administrateur</small>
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
