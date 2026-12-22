"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { prismaJeu } from "@/lib/dbJeu";
import { lireTamponZoho, chercherCompte, lireInvestisseursBalises, lireAnimateursBalises } from "@/lib/zoho";
import { ficheDiligence } from "@/lib/pappers";
import { noterDiligence, POIDS_DEFAUT } from "@/lib/diligence";
import { payloadJeuDe, payloadPushJeuDe, produitVersType, type PayloadJeu } from "@/lib/jeu";
import { buildSpvScheduleRows } from "@/lib/spvSchedule";

// Brique A3 — synchro du tampon Zoho : Deals balisés « Carbon-Stop » du
// pipeline « Refinancement ». Idempotent, JAMAIS de suppression (archivage
// motivé uniquement) : upsert par zohoDealId unique. Sur modification
// constatée : badge MAJ Zoho + analyse marquée obsolète (R-STAT-5).
// Chaque passage est journalisé (AuditLog SYNC_TAMPON), succès comme échec.

export async function synchroniserTampon(): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");

  type MetaSynchro = {
    totales?: number;
    creees?: number;
    misesAJour?: number;
    inchangees?: number;
    incompletes?: number;
    erreur?: string;
  };
  let meta: MetaSynchro = {};
  try {
    const deals = await lireTamponZoho();
    let creees = 0;
    let misesAJour = 0;
    let inchangees = 0;
    for (const d of deals) {
      const existante = await prisma.affaire.findUnique({
        where: { zohoDealId: d.zohoDealId },
      });
      if (!existante) {
        await prisma.affaire.create({
          data: {
            zohoDealId: d.zohoDealId,
            name: d.name,
            beneficiary: d.beneficiary,
            region: d.region,
            siren: d.siren,
            departement: d.departement,
            ville: d.ville,
            gps: d.gps,
            etape: d.etape,
            produit: d.produit,
            amountCents: d.amountCents,
            durationMonths: d.durationMonths,
            coutsSpvCents: d.coutsSpvCents,
            fraisMontageCents: d.fraisMontageCents,
            montantFinanceCents: d.montantFinanceCents,
            ratioApportPct: d.ratioApportPct,
            apportSpvCents: d.apportSpvCents,
            apportClientCents: d.apportClientCents,
            collecteClubCents: d.collecteClubCents,
            collectePct: d.collectePct,
            // Moteur SPV (21/12) : loyers réels du chiffrage. clubMarginPct
            // (part de la marge revenant au club) n'est PAS lu au CRM :
            // null = défaut 50 au transport, override préservé en update.
            loyerClientCents: d.loyerClientCents,
            loyerBanqueCents: d.loyerBanqueCents,
            vrCents: d.vrCents,
            financeur: d.financeur,
            description: d.description,
            zohoUpdatedAt: new Date(),
          },
        });
        creees++;
        continue;
      }
      const modifiee =
        existante.name !== d.name ||
        existante.beneficiary !== d.beneficiary ||
        existante.region !== d.region ||
        existante.siren !== d.siren ||
        existante.departement !== d.departement ||
        existante.ville !== d.ville ||
        existante.gps !== d.gps ||
        existante.etape !== d.etape ||
        existante.produit !== d.produit ||
        existante.amountCents !== d.amountCents ||
        existante.durationMonths !== d.durationMonths ||
        existante.coutsSpvCents !== d.coutsSpvCents ||
        existante.fraisMontageCents !== d.fraisMontageCents ||
        existante.montantFinanceCents !== d.montantFinanceCents ||
        existante.ratioApportPct !== d.ratioApportPct ||
        existante.apportSpvCents !== d.apportSpvCents ||
        existante.apportClientCents !== d.apportClientCents ||
        existante.collecteClubCents !== d.collecteClubCents ||
        existante.collectePct !== d.collectePct ||
        existante.loyerClientCents !== d.loyerClientCents ||
        existante.loyerBanqueCents !== d.loyerBanqueCents ||
        existante.vrCents !== d.vrCents ||
        existante.financeur !== d.financeur ||
        existante.description !== d.description;
      if (!modifiee) {
        inchangees++;
        continue;
      }
      await prisma.affaire.update({
        where: { id: existante.id },
        data: {
          name: d.name,
          beneficiary: d.beneficiary,
          region: d.region,
          siren: d.siren,
          departement: d.departement,
          ville: d.ville,
          gps: d.gps,
          etape: d.etape,
          produit: d.produit,
          amountCents: d.amountCents,
          durationMonths: d.durationMonths,
          coutsSpvCents: d.coutsSpvCents,
          fraisMontageCents: d.fraisMontageCents,
          montantFinanceCents: d.montantFinanceCents,
          ratioApportPct: d.ratioApportPct,
          apportSpvCents: d.apportSpvCents,
          apportClientCents: d.apportClientCents,
          collecteClubCents: d.collecteClubCents,
          collectePct: d.collectePct,
          loyerClientCents: d.loyerClientCents,
          loyerBanqueCents: d.loyerBanqueCents,
          vrCents: d.vrCents,
          financeur: d.financeur,
          description: d.description,
          analysisObsolete: true,
          zohoUpdatedAt: new Date(),
        },
      });
      misesAJour++;
    }
    // Contrôle de complétude (A3-bis, étendu C0 — spec clubs v3.1 §3) : une
    // affaire sans SIREN, sans région ou sans DÉPARTEMENT est incomplète —
    // badge dans le tampon, écartée du sélecteur de due diligence. Le dept
    // est bloquant au même titre que la région (maille départementale des
    // clubs) ; ville et gps restent purement indicatifs. Décompte affiché
    // dans la pastille de synchro.
    const incompletes = await prisma.affaire.count({
      where: {
        status: { not: "ARCHIVEE" },
        OR: [{ siren: null }, { region: null }, { departement: null }],
      },
    });
    meta = { totales: deals.length, creees, misesAJour, inchangees, incompletes };
  } catch (e) {
    meta = { erreur: e instanceof Error ? e.message : String(e) };
  }

  await prisma.auditLog.create({
    data: {
      action: "SYNC_TAMPON",
      actor: session.user?.name ?? "administrateur",
      meta,
    },
  });

  revalidatePath("/affaires");
  revalidatePath("/affaires/tampon");
}

// ---------------------------------------------------------------------------
// Brique A4 — due diligence IA (agent-bénéficiaires + Pappers) :
// 1. compte Zoho du bénéficiaire (SIREN + région) ;
// 2. fiche Pappers (finances 3 exercices + scoring non financier) ;
// 3. notation sur les 8 postes pondérés par l'agent Mistral dédié ;
// 4. stockage DueDiligence + passage ANALYSEE (R-STAT-2).
// Journalisée (AuditLog ANALYSE), succès comme échec. L'affaire reste
// SELECTIONNEE si elle l'était déjà (la relance rafraîchit son analyse).

export async function lancerDiligence(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");

  const affaireId = String(formData.get("affaireId") ?? "");
  const affaire = await prisma.affaire.findUnique({ where: { id: affaireId } });
  if (!affaire) throw new Error("Affaire introuvable — synchroniser le tampon puis réessayer.");

  // Journal de progression : UNE ligne ANALYSE créée au départ et mise à jour
  // étape par étape pendant le vol — l'écran BOA-4 se rafraîchit en direct
  // (AutoRefresh) tant que la ligne porte enCours: true (garde < 3 min).
  const journal = await prisma.auditLog.create({
    data: {
      action: "ANALYSE",
      actor: "agent-bénéficiaires",
      meta: JSON.parse(
        JSON.stringify({ affaire: affaire.name, enCours: true, etape: "zoho" })
      ),
    },
  });
  let meta: Record<string, unknown> = { affaire: affaire.name, enCours: true, etape: "zoho" };
  const avancer = async (m: Record<string, unknown>) => {
    meta = { ...meta, ...m };
    await prisma.auditLog.update({
      where: { id: journal.id },
      data: { meta: JSON.parse(JSON.stringify(meta)) },
    });
  };
  try {
    // 1) Compte bénéficiaire Zoho : SIREN + région.
    const compte = await chercherCompte(affaire.beneficiary);
    if (!compte) {
      throw new Error(
        `Compte Zoho « ${affaire.beneficiary} » introuvable par nom exact : vérifier l'intitulé du compte dans le CRM.`
      );
    }
    if (!compte.siren) {
      throw new Error(
        `SIREN absent du compte Zoho « ${compte.nom} » (champ SIRET) : renseigner la fiche du bénéficiaire.`
      );
    }
    await avancer({ etape: "pappers", zoho: "ok", siren: compte.siren, region: compte.region });

    // 2) Fiche Pappers (scoring en repli si les crédits sont épuisés).
    const pappers = await ficheDiligence(compte.siren);
    const pappersOk =
      pappers.scoringStatut === "ok" ? "ok" : "ok sans scoring (crédits Pappers)";
    await avancer({ etape: "agent", pappers: pappersOk });

    // 3) Poids des 8 postes : snapshot au moment de l'analyse.
    const cfg = await prisma.criteriaConfig.findFirst();
    const poids =
      cfg && Array.isArray(cfg.weights) && cfg.weights.length === 8
        ? (cfg.weights as number[])
        : POIDS_DEFAUT;

    // 4) Notation par l'agent-bénéficiaires (poids des 8 postes passés à l'agent).
    const resultat = await noterDiligence({
      affaire: {
        name: affaire.name,
        beneficiary: affaire.beneficiary,
        etape: affaire.etape,
        produit: affaire.produit,
        financeur: affaire.financeur,
        montantEuros: affaire.amountCents != null ? Math.round(affaire.amountCents / 100) : null,
        dureeMois: affaire.durationMonths,
        description: affaire.description,
      },
      compte: {
        region: compte.region,
        industry: compte.industry,
        chiffreAffairesEuros: compte.chiffreAffaires,
        effectif: compte.effectif,
      },
      pappers: {
        denomination: pappers.denomination,
        etat: pappers.etat,
        formeJuridique: pappers.formeJuridique,
        dateCreation: pappers.dateCreation,
        region: pappers.region,
        dirigeants: pappers.dirigeants.map((d) => ({
          nom: d.nom,
          qualite: d.qualite,
          age: d.age,
        })),
        finances: pappers.finances.map((f) => ({
          annee: f.annee,
          ca: f.ca,
          resultatNet: f.resultatNet,
          ebitda: f.ebitda,
        })),
        proceduresCollectives: pappers.proceduresCollectives,
        scoring: pappers.scoring
          ? {
              note: pappers.scoring.note,
              score: pappers.scoring.score,
              probabiliteDefaillance1an: pappers.scoring.probabiliteDefaillance1an,
              risque: pappers.scoring.risque,
            }
          : null,
        scoringStatut: pappers.scoringStatut,
      },
    }, poids);
    await avancer({ etape: "rapport", agent: "ok" });

    // 5) Persistance : rapport + note + état plateforme.
    await prisma.dueDiligence.create({
      data: {
        affaireId: affaire.id,
        note: resultat.note,
        report: JSON.parse(JSON.stringify({ postes: resultat.postes, synthese: resultat.synthese })),
        criteriaSet: poids,
      },
    });
    await prisma.affaire.update({
      where: { id: affaire.id },
      data: {
        status: affaire.status === "NOUVELLE" ? "ANALYSEE" : affaire.status,
        analysisObsolete: false,
        siren: compte.siren,
        region: compte.region ?? pappers.region ?? affaire.region,
      },
    });
    // Bilan final : la ligne d'audit est close (plus de enCours), avec la note.
    await prisma.auditLog.update({
      where: { id: journal.id },
      data: {
        meta: JSON.parse(
          JSON.stringify({
            affaire: affaire.name,
            zoho: "ok",
            pappers: pappersOk,
            agent: "ok",
            rapport: "ok",
            siren: compte.siren,
            region: compte.region,
            note: resultat.note,
            modele: resultat.modele,
          })
        ),
      },
    });
  } catch (e) {
    // Échec : la ligne d'audit est close avec l'erreur et les étapes atteintes.
    await prisma.auditLog.update({
      where: { id: journal.id },
      data: {
        meta: JSON.parse(
          JSON.stringify({
            ...meta,
            enCours: false,
            etape: null,
            erreur: e instanceof Error ? e.message : String(e),
          })
        ),
      },
    });
  }

  revalidatePath("/affaires");
  revalidatePath("/affaires/tampon");
  revalidatePath("/affaires/due-diligence");
  revalidatePath("/affaires/notees");
  revalidatePath("/affaires/a-simuler");
}

// ---------------------------------------------------------------------------
// Brique A5 — sélection manuelle (R-STAT-3), retrait réversible et envoi au
// jeu (R-STAT-4). Sélection MANUELLE uniquement (cut auto différé, D-acté).
// Le retrait ramène l'affaire ANALYSEE (note conservée, rien n'est jamais
// supprimé). L'envoi crée UN GamePushLog par affaire : idempotent par
// unicité (affaireId unique + zohoDealId dans le payload), une affaire
// déjà envoyée n'est JAMAIS re-poussée. Tout est journalisé (SELECTION,
// ENVOI_JEU), succès comme échec.

export async function selectionnerAffaire(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  const affaireId = String(formData.get("affaireId") ?? "");
  try {
    const affaire = await prisma.affaire.findUnique({ where: { id: affaireId } });
    if (!affaire) throw new Error("Affaire introuvable — rafraîchir la page puis réessayer.");
    if (affaire.status === "ENVOYEE") throw new Error("Affaire déjà envoyée au jeu.");
    if (affaire.status === "ARCHIVEE") throw new Error("Affaire archivée.");
    if (affaire.status === "NOUVELLE") throw new Error("Affaire pas encore analysée.");
    await prisma.affaire.update({
      where: { id: affaire.id },
      data: { status: "SELECTIONNEE" },
    });
    await prisma.auditLog.create({
      data: {
        action: "SELECTION",
        actor,
        meta: JSON.parse(
          JSON.stringify({ affaire: affaire.name, zohoDealId: affaire.zohoDealId })
        ),
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.auditLog.create({
      data: {
        action: "SELECTION",
        actor,
        meta: JSON.parse(JSON.stringify({ affaire: affaireId, erreur: message })),
      },
    });
    throw new Error(message);
  }

  revalidatePath("/affaires");
  revalidatePath("/affaires/notees");
  revalidatePath("/affaires/a-simuler");
  revalidatePath("/affaires/envoi");
}

export async function retirerAffaire(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  const affaireId = String(formData.get("affaireId") ?? "");
  try {
    const affaire = await prisma.affaire.findUnique({ where: { id: affaireId } });
    if (!affaire) throw new Error("Affaire introuvable — rafraîchir la page puis réessayer.");
    if (affaire.status !== "SELECTIONNEE") {
      throw new Error(
        "Seule une affaire sélectionnée (non encore envoyée) peut être retirée ; une affaire envoyée reste dans le jeu."
      );
    }
    await prisma.affaire.update({
      where: { id: affaire.id },
      data: { status: "ANALYSEE" }, // retour aux notées : note conservée, rien de supprimé
    });
    await prisma.auditLog.create({
      data: {
        action: "SELECTION",
        actor,
        meta: JSON.parse(
          JSON.stringify({ affaire: affaire.name, zohoDealId: affaire.zohoDealId, retrait: true })
        ),
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.auditLog.create({
      data: {
        action: "SELECTION",
        actor,
        meta: JSON.parse(JSON.stringify({ affaire: affaireId, retrait: true, erreur: message })),
      },
    });
    throw new Error(message);
  }

  revalidatePath("/affaires");
  revalidatePath("/affaires/notees");
  revalidatePath("/affaires/a-simuler");
  revalidatePath("/affaires/envoi");
}

export async function envoyerAuJeu(): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  // Jonction RÉELLE avec le jeu (brique G1 du chantier 2, retour du
  // 15/12) : le bouton pousse chaque payload au stock ReadyDeal DU
  // JEU par POST /api/game-push (secret partagé x-game-push-secret).
  // Le journal GamePushLog local reste la mémoire des payloads mais
  // ne remplace pas le push : une affaire n'est visible des clubs que
  // si le jeu l'a créée, ou la connaît déjà (idempotence zohoDealId,
  // R5). Les affaires ENVOYEE ici mais jamais reçues par le jeu sont
  // RATTRAPÉES à chaque clic.

  const pushUrl = process.env.GAME_PUSH_URL;
  const pushSecret = process.env.GAME_PUSH_SECRET;
  if (!pushUrl || !pushSecret) {
    throw new Error(
      "Push vers le jeu non configuré : renseignez GAME_PUSH_URL " +
      '(ex. "http://localhost:3500/api/game-push") et GAME_PUSH_SECRET ' +
      "(même valeur que le .env du jeu) dans le .env du back-office, " +
      "puis relancez npm run dev.",
    );
  }

  let meta: Record<string, unknown> = {};
  let envoyees = 0;
  let rattrapees = 0;
  let poussees = 0;
  let dejaConnues = 0;
  let recreees = 0;
  let totales = 0;
  const erreurs: string[] = [];
  try {
    const selection = await prisma.affaire.findMany({
      where: { status: { in: ["SELECTIONNEE", "ENVOYEE"] } },
      orderBy: { createdAt: "asc" },
      include: {
        analyses: { orderBy: { createdAt: "desc" } as const, take: 1 },
        push: true,
      },
    });
    totales = selection.length;

    // Fix 22/12 (retour Olivier, restauration incomplète : après
    // suppression du stock du jeu, l'affaire recréée revenait sans
    // apport ni durée en mois) : une affaire ENVOYÉE absente du stock
    // est RECréée par ce push — elle repart alors du payload COURANT
    // (montage SPV complet : apport, durée en mois, loyers), pas du
    // snapshot historique d'avant FO-3. Lecture du stock réel avant
    // la boucle (même client base que la console des clubs) ; base
    // du jeu injoignable : comportement antérieur conservé
    // (payload historique).
    let auStock: Set<string | null> | null = null;
    try {
      const stock = await prismaJeu().readyDeal.findMany({
        select: { zohoDealId: true },
      });
      auStock = new Set(stock.map((s) => s.zohoDealId));
    } catch {
      auStock = null;
    }

    for (const a of selection) {
      const absente = auStock !== null && !auStock.has(a.zohoDealId);
      // Payload de référence : le journal HISTORIQUE quand il existe
      // (jamais réécrit), le payload courant pour une nouvelle affaire
      // — et, depuis le fix 22/12, pour une affaire absente du stock
      // (recréation avec les données du jour).
      const payload: PayloadJeu =
        a.push && !absente
          ? (a.push.payload as unknown as PayloadJeu)
          : payloadJeuDe(a);

      let reponse: { status?: string; error?: string } = {};
      try {
        const res = await fetch(pushUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-game-push-secret": pushSecret,
          },
          body: JSON.stringify(payloadPushJeuDe(payload)),
          cache: "no-store",
        });
        reponse = await res.json().catch(() => ({}));
        if (!res.ok) {
          erreurs.push(
            a.name + " : HTTP " + res.status + (reponse.error ? " - " + reponse.error : ""),
          );
          continue;
        }
      } catch (e) {
        erreurs.push(
          a.name +
            " : jeu injoignable sur " +
            pushUrl +
            " (" +
            (e instanceof Error ? e.message : String(e)) +
            ")",
        );
        continue;
      }
      if (reponse.status === "created") poussees++;
      else if (reponse.status === "ignored") dejaConnues++;
      else {
        erreurs.push(a.name + " : réponse inattendue du jeu.");
        continue;
      }

      if (a.push) {
        if (absente) {
          // Fix 22/12 : recréation avec le payload courant — le
          // journal est rafraîchi pour refléter ce que le jeu détient
          // désormais (il reste la mémoire du DERNIER payload reçu,
          // l'historique antérieur vit dans l'auditLog).
          await prisma.gamePushLog.update({
            where: { id: a.push.id },
            data: {
              payload: JSON.parse(JSON.stringify(payload)),
              pushedAt: new Date(),
            },
          });
          recreees++;
        } else {
          // Déjà journalisée localement : état aligné, rien de plus.
          rattrapees++;
        }
      } else {
        await prisma.gamePushLog.create({
          data: {
            affaireId: a.id,
            payload: JSON.parse(JSON.stringify(payload)),
          },
        });
        envoyees++;
      }
      if (a.status === "SELECTIONNEE") {
        await prisma.affaire.update({
          where: { id: a.id },
          data: { status: "ENVOYEE" },
        });
      }
    }
    meta = {
      totales,
      envoyees,
      rattrapees,
      recreees,
      poussees,
      dejaConnues,
      erreurs,
    };
  } catch (e) {
    meta = {
      totales,
      envoyees,
      rattrapees,
      recreees,
      poussees,
      dejaConnues,
      erreurs,
      erreur: e instanceof Error ? e.message : String(e),
    };
    await prisma.auditLog.create({
      data: { action: "ENVOI_JEU", actor, meta: JSON.parse(JSON.stringify(meta)) },
    });
    throw new Error(e instanceof Error ? e.message : String(e));
  }

  if (totales > 0 && erreurs.length === totales) {
    await prisma.auditLog.create({
      data: { action: "ENVOI_JEU", actor, meta: JSON.parse(JSON.stringify(meta)) },
    });
    throw new Error(
      "Aucune affaire n'a pu être poussée au jeu. Vérifiez que le jeu est lancé " +
      "(npm run dev, port 3500) et que GAME_PUSH_SECRET est identique des deux " +
      "côtés. Détail : " + erreurs[0],
    );
  }

  await prisma.auditLog.create({
    data: { action: "ENVOI_JEU", actor, meta: JSON.parse(JSON.stringify(meta)) },
  });

  if (erreurs.length > 0) {
    const reussies = totales - erreurs.length;
    throw new Error(
      "Envoi partiel : " +
      reussies +
      "/" +
      totales +
      " affaires poussées au jeu. Échecs : " +
      erreurs.join(" · "),
    );
  }

  revalidatePath("/affaires");
  revalidatePath("/affaires/notees");
  revalidatePath("/affaires/a-simuler");
  revalidatePath("/affaires/envoi");
}

// ---------------------------------------------------------------------------
// FO-3 (brique 3 « Économie réelle », D4/D5 actés) — recalage du stock du
// JEU sur l'apport du montage SPV. Les affaires poussées AVANT le re-basing
// du payload (base = prix HT) sont déjà connues du jeu (idempotence R5 : un
// re-push est IGNORÉ) : cette action met à jour DIRECTEMENT les ReadyDeal
// correspondantes dans la base du jeu (prismaJeu) — base de souscription =
// APPORT, plus les 8 champs SPV, le prix de l'équipement et, depuis le
// 21/12, la durée en mois du tampon quand elle est valide. Ne touche ni au
// statut, ni aux copies déjà simulées dans les clubs (elles appartiennent à
// leurs sessions), ni au journal GamePushLog (mémoire historique, jamais
// réécrit). Journalisée AuditLog RECALAGE_SPV, succès comme échec.

export async function recalerMontageSpv(): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  type MetaRecalage = {
    totales?: number;
    recalees?: number;
    // Brique 2 (21/12) : copies déjà simulées en club dont l'échéancier
    // V3 a été régénéré par ce recalage.
    copiesRecalees?: number;
    absentes?: number;
    erreurs?: string[];
    erreur?: string;
  };
  let meta: MetaRecalage = {};

  try {
    const affaires = await prisma.affaire.findMany({
      where: { status: "ENVOYEE", apportSpvCents: { not: null } },
      orderBy: { createdAt: "asc" },
    });
    if (affaires.length === 0) {
      throw new Error(
        "Aucune affaire envoyée ne porte de montage SPV : synchronisez " +
          "le tampon puis sélectionnez et envoyez des affaires chiffrées.",
      );
    }

    const db = prismaJeu();
    const erreurs: string[] = [];
    let recalees = 0;
    let copiesRecalees = 0;
    let absentes = 0;
    for (const a of affaires) {
      const apport = a.apportSpvCents;
      // Garde de type : le filtre garantit un apport non nul.
      if (apport === null) continue;
      // Type de produit traduit du libellé CRM (21/12) : le test
      // d'avant (`a.produit === "CREDIT_BAIL"`) ne matchait JAMAIS
      // (le tampon porte « Location/Cession »), la base restait au
      // prix HT au lieu de l'apport.
      const typeJeu = produitVersType(a.produit);
      try {
        const ready = await db.readyDeal.findUnique({
          where: { zohoDealId: a.zohoDealId },
          select: { id: true },
        });
        if (!ready) {
          absentes++;
          continue;
        }
        await db.readyDeal.update({
          where: { zohoDealId: a.zohoDealId },
          data: {
            // FO-3 + D6 (21/12) : la base de souscription du jeu devient
            // l'apport UNIQUEMENT en crédit-bail (montage SPV) ; capital
            // et prêt participatif souscrivent la LEVÉE / le PRÊT entier —
            // la base reste le prix HT (fix des Corrèze BGI/MAL/GAU
            // souscrites sur l'« apport »).
            targetAmountCents:
              typeJeu === "CREDIT_BAIL" ? apport : a.amountCents,
            // Le push historique ne portait PAS le type (libellé CRM
            // non traduit → productType null au jeu) : le recalage le
            // pose désormais, l'éditeur du jeu pré-remplit le bon
            // produit. Un libellé inconnu n'écrase rien.
            ...(typeJeu !== null ? { productType: typeJeu } : {}),
            equipmentAmountCents: a.amountCents,
            // Durée (21/12, retour Olivier « durée 0 ») : l'envoi au jeu
            // REJOUE le payload historique journalisé au premier envoi —
            // une durée d'époque (ex. 6, refusée par la garde 12-360)
            // arrive null sur la fiche recréée. Le recalage réécrit la
            // durée COURANTE du tampon quand elle est valide ; sinon la
            // fiche garde sa valeur (une saisie manuelle n'est jamais
            // écrasée par une donnée invalide).
            ...(a.durationMonths !== null &&
            a.durationMonths >= 12 &&
            a.durationMonths <= 360
              ? { durationMonths: a.durationMonths }
              : {}),
            spvCostCents: a.coutsSpvCents,
            spvFeesCents: a.fraisMontageCents,
            financedAmountCents: a.montantFinanceCents,
            contributionRatioPct: a.ratioApportPct,
            contributionCents: a.apportSpvCents,
            clientContributionCents: a.apportClientCents,
            clubRaiseCents: a.collecteClubCents,
            clubRaisePct: a.collectePct,
            // Moteur SPV (21/12) : loyers réels + part club (défaut 50,
            // partage 50/50 Lesbats). Le jeu ignore ces clés tant que sa
            // migration v3.16.0 n'est pas passée (message de migration
            // explicite attrapé plus bas).
            loyerClientCents: a.loyerClientCents,
            loyerBanqueCents: a.loyerBanqueCents,
            vrCents: a.vrCents,
            clubMarginPct: a.clubMarginPct ?? 50,
          },
        });

        // Brique 2 (21/12, « comment modifier le 50 % ») : le recalage
        // ne réglait que le STOCK — les affaires déjà simulées en club
        // gardaient leur ancien échéancier jusqu'à une re-simulation
        // manuelle. Les copies crédit-bail chiffrées sont mises à jour
        // (loyers réels, part club, durée) et leur échéancier V3 est
        // RÉGÉNÉRÉ : le jeu recalcule son journal depuis l'origine à
        // chaque validation de jalon, l'effet tombe donc au prochain
        // jalon validé. La base de souscription des copies n'est
        // JAMAIS touchée : les souscriptions vivantes font foi. Une
        // copie non crédit-bail ou un calibrage incomplet ne déclenche
        // AUCUNE écriture (repli explicite, jamais de destruction).
        if (typeJeu === "CREDIT_BAIL") {
          const copies = await db.deal.findMany({
            where: { readyDealId: ready.id },
          });
          for (const copie of copies) {
            if (copie.type !== "CREDIT_BAIL") continue;
            const duree =
              a.durationMonths !== null &&
              a.durationMonths >= 12 &&
              a.durationMonths <= 360
                ? a.durationMonths
                : copie.durationMonths;
            const pretBancaireCents =
              a.montantFinanceCents !== null
                ? a.montantFinanceCents -
                  (a.apportSpvCents ?? copie.targetAmountCents)
                : null;
            const entries = buildSpvScheduleRows({
              targetAmountCents: copie.targetAmountCents,
              loyerClientCents: a.loyerClientCents,
              loyerBanqueCents: a.loyerBanqueCents,
              vrClientCents: a.vrCents,
              clubMarginPct: a.clubMarginPct ?? 50,
              pretBancaireCents,
              durationMonths: duree,
            });
            if (entries.length === 0) continue;
            await db.deal.update({
              where: { id: copie.id },
              data: {
                loyerClientCents: a.loyerClientCents,
                loyerBanqueCents: a.loyerBanqueCents,
                vrCents: a.vrCents,
                clubMarginPct: a.clubMarginPct ?? 50,
                ...(a.durationMonths !== null &&
                a.durationMonths >= 12 &&
                a.durationMonths <= 360
                  ? { durationMonths: a.durationMonths }
                  : {}),
              },
            });
            await db.scheduleEntry.deleteMany({
              where: { dealId: copie.id },
            });
            await db.scheduleEntry.createMany({
              data: entries.map((entry) => ({ ...entry, dealId: copie.id })),
            });
            copiesRecalees++;
          }
        }
        recalees++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes("does not exist") || msg.includes("column")) {
          erreurs.push(
            a.name +
              " : base du jeu à migrer — lancez npm run db:push côté jeu " +
              "(colonnes SPV + equipmentAmountCents) puis réessayez.",
          );
        } else {
          erreurs.push(a.name + " : " + msg);
        }
      }
    }
    meta = {
      totales: affaires.length,
      recalees,
      copiesRecalees,
      absentes,
      erreurs,
    };

    if (erreurs.length > 0) {
      throw new Error(
        "Recalage partiel : " +
          recalees +
          "/" +
          affaires.length +
          " affaire(s) recalée(s). Échecs : " +
          erreurs.join(" · "),
      );
    }
  } catch (e) {
    meta = { ...meta, erreur: e instanceof Error ? e.message : String(e) };
    await prisma.auditLog.create({
      data: {
        action: "RECALAGE_SPV",
        actor,
        meta: JSON.parse(JSON.stringify(meta)),
      },
    });
    throw new Error(e instanceof Error ? e.message : String(e));
  }

  await prisma.auditLog.create({
    data: {
      action: "RECALAGE_SPV",
      actor,
      meta: JSON.parse(JSON.stringify(meta)),
    },
  });

  revalidatePath("/affaires/envoi");
}

// ---------------------------------------------------------------------------
// Brique A6 — critères modulables (poids des 8 postes, total FIGÉ à 20,
// arbitrage Olivier 08/12) et archivage motivé (jamais une ENVOYEE).
// Journalisées AuditLog CRITERES / ARCHIVAGE, succès comme échec.

export async function enregistrerPoids(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  // Durcissement : validation STRICTE côté serveur (le contrôle client du
  // PoidsForm n'est qu'un confort, jamais une garantie).
  const poids: number[] = [];
  for (let i = 0; i < 8; i++) {
    const brut = String(formData.get(`poids_${i}`) ?? "").trim();
    const v = Number(brut);
    if (!/^\d+$/.test(brut) || !Number.isFinite(v) || v < 0 || v > 6) {
      throw new Error(
        `Poids n°${i + 1} invalide (« ${brut} ») : chaque poids est un entier de 0 à 6.`
      );
    }
    poids.push(v);
  }
  const total = poids.reduce((s, v) => s + v, 0);
  if (total !== 20) {
    throw new Error(
      `Le total des 8 poids doit être 20 (note entière /20 du jeu) : total reçu ${total}.`
    );
  }
  const cfg = await prisma.criteriaConfig.findFirst();
  const anciens =
    cfg && Array.isArray(cfg.weights) ? (cfg.weights as number[]) : null;
  if (cfg) {
    await prisma.criteriaConfig.update({
      where: { id: cfg.id },
      data: { weights: JSON.parse(JSON.stringify(poids)) },
    });
  } else {
    await prisma.criteriaConfig.create({
      data: { weights: JSON.parse(JSON.stringify(poids)) },
    });
  }
  await prisma.auditLog.create({
    data: {
      action: "CRITERES",
      actor,
      meta: JSON.parse(JSON.stringify({ anciens, poids, total })),
    },
  });
  revalidatePath("/affaires/criteres");
  revalidatePath("/affaires/due-diligence");
}

// Brique « part club » (21/12) : la part de la marge SPV revenant au
// club est un override PAR AFFAIRE (null = défaut 50, partage 50/50
// Lesbats), porté par le tampon — le CRM ne l'a pas (choix du 21/12).
// Éditable dans la fiche du tampon ; le poussage et le recalage la
// transportent vers le jeu, et le recalage régénère depuis la brique 2
// l'échéancier V3 des affaires déjà simulées en club.
export async function enregistrerPartClub(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  const affaireId = String(formData.get("affaireId") ?? "");
  const brut = String(formData.get("clubMarginPct") ?? "").trim();
  // Champ vide = retour au défaut (null) : la part redevient 50 au
  // transport. Sinon : nombre de 0 à 100, décimales admises (le moteur
  // du jeu la borne de toute façon au transport et au calcul).
  let clubMarginPct: number | null = null;
  if (brut !== "") {
    const v = Number(brut.replace(",", "."));
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      throw new Error(
        `Part club invalide (« ${brut} ») : saisir un nombre de 0 à 100, ou laisser vide pour revenir au défaut 50 %.`
      );
    }
    clubMarginPct = v;
  }
  const affaire = await prisma.affaire.findUnique({
    where: { id: affaireId },
    select: { id: true, name: true, clubMarginPct: true },
  });
  if (!affaire) throw new Error("Affaire inconnue.");
  await prisma.affaire.update({
    where: { id: affaire.id },
    data: { clubMarginPct },
  });
  await prisma.auditLog.create({
    data: {
      action: "PART_CLUB",
      actor,
      meta: JSON.parse(
        JSON.stringify({
          affaire: affaire.name,
          ancien: affaire.clubMarginPct,
          clubMarginPct,
        })
      ),
    },
  });
  revalidatePath("/affaires/tampon");
}

export async function archiverAffaire(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  const affaireId = String(formData.get("affaireId") ?? "");
  const raison = String(formData.get("raison") ?? "").trim();
  try {
    const affaire = await prisma.affaire.findUnique({ where: { id: affaireId } });
    if (!affaire) throw new Error("Affaire introuvable — rafraîchir la page puis réessayer.");
    if (!raison) throw new Error("Motif d'archivage obligatoire : indiquer la raison.");
    // Fix 22/12 (retour Olivier, LES-001 supprimée du stock du jeu
    // restait « non archivable ») : ENVOYEE est une MÉMOIRE d'envoi,
    // pas une présence réelle. Une affaire envoyée mais ABSENTE du
    // stock du jeu (supprimée côté jeu) redevient archivable — une
    // fois ARCHIVEE, elle n'est plus jamais re-poussée (l'envoi ne
    // lit que SELECTIONNEE/ENVOYEE). Encore au stock du jeu :
    // refus (retirez-la d'abord côté jeu, Animation → Affaires).
    // Base du jeu injoignable : refus prudent, présence invérifiable.
    if (affaire.status === "ENVOYEE") {
      let auJeu: boolean | null = null;
      try {
        const ready = await prismaJeu().readyDeal.findUnique({
          where: { zohoDealId: affaire.zohoDealId },
          select: { id: true },
        });
        auJeu = ready !== null;
      } catch {
        auJeu = null;
      }
      if (auJeu !== false) {
        throw new Error(
          auJeu === null
            ? "Base du jeu injoignable : présence au stock du jeu invérifiable, archivage refusé — relancez le jeu puis réessayez."
            : "Affaire encore présente au stock du jeu : retirez-la du stock côté jeu (Animation → Affaires) avant de l'archiver ici.",
        );
      }
    }
    if (affaire.status === "ARCHIVEE") throw new Error("Affaire déjà archivée.");
    await prisma.affaire.update({
      where: { id: affaire.id },
      data: {
        status: "ARCHIVEE",
        archivedAt: new Date(),
        archiveReason: raison,
      },
    });
    await prisma.auditLog.create({
      data: {
        action: "ARCHIVAGE",
        actor,
        meta: JSON.parse(
          JSON.stringify({ affaire: affaire.name, zohoDealId: affaire.zohoDealId, raison })
        ),
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.auditLog.create({
      data: {
        action: "ARCHIVAGE",
        actor,
        meta: JSON.parse(JSON.stringify({ affaire: affaireId, erreur: message })),
      },
    });
    throw new Error(message);
  }

  revalidatePath("/affaires");
  revalidatePath("/affaires/tampon");
  revalidatePath("/affaires/notees");
  revalidatePath("/affaires/a-simuler");
}

// ---------------------------------------------------------------------------
// Brique C5 (spec clubs v3.1 §4) — flux n°2 « Joueurs » : bouton « Envoyer
// les investisseurs au jeu » (écran BOA-7, à côté de l'envoi d'affaires).
// Les contacts balisés « Club Investisseur » du CRM alimentent le tampon
// JoueurPotentiel DE LA BASE DU JEU (D-CLB0b : écriture directe via le
// second client Prisma prismaJeu, aucune sync, aucun HTTP). R-CLB-7 :
// idempotence par zohoContactId — un contact re-poussé MET À JOUR sa
// fiche sans dupliquer ni casser le rattachement ; un joueur n'est
// JAMAIS supprimé. Un contact sans email est ignoré (aucune clé de
// rapprochement Player) ; un contact sans dept part avec dept null
// (badge « à compléter dans Zoho », inaffectable en actif). Chaque
// passage est journalisé (AuditLog ENVOI_JOUEURS + JoueurPushLog),
// succès comme échec.

export async function envoyerJoueursAuJeu(): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  let meta: Record<string, unknown> = {};
  let crees = 0;
  let misAJour = 0;
  let sansEmail = 0;
  let sansDept = 0;
  let conflits = 0;
  let totaux = 0;
  try {
    const contacts = await lireInvestisseursBalises();
    totaux = contacts.length;
    const jeu = prismaJeu();
    for (const p of contacts) {
      if (!p.email) {
        sansEmail++;
        continue;
      }
      if (!p.departement) sansDept++;
      const existant = await jeu.joueurPotentiel.findUnique({
        where: { zohoContactId: p.zohoContactId },
      });
      // R-CLB-7 : mise à jour de la fiche SANS toucher au statut du tampon
      // (DISPONIBLE/AFFECTE/ECARTE) ni au rattachement (membres).
      const data = {
        nom: p.nom,
        prenom: p.prenom,
        email: p.email,
        codeDept: p.departement,
        ville: p.ville,
        region: p.region,
        source: p.source,
      };
      try {
        if (existant) {
          await jeu.joueurPotentiel.update({
            where: { zohoContactId: p.zohoContactId },
            data,
          });
          misAJour++;
        } else {
          await jeu.joueurPotentiel.create({
            data: { zohoContactId: p.zohoContactId, ...data },
          });
          crees++;
        }
      } catch {
        // Email déjà porté par un autre contact (contrainte @unique) : le
        // contact est écarté du flux, compté, le reste continue.
        conflits++;
        continue;
      }
      // Journal du contrat : la ligne suit le DERNIER payload envoyé.
      await prisma.joueurPushLog.upsert({
        where: { zohoContactId: p.zohoContactId },
        create: { zohoContactId: p.zohoContactId, payload: JSON.parse(JSON.stringify(p)) },
        update: { payload: JSON.parse(JSON.stringify(p)), pushedAt: new Date() },
      });
    }
    meta = { totaux, crees, misAJour, sansEmail, sansDept, conflits };
  } catch (e) {
    meta = {
      totaux,
      crees,
      misAJour,
      sansEmail,
      sansDept,
      conflits,
      erreur: e instanceof Error ? e.message : String(e),
    };
    await prisma.auditLog.create({
      data: {
        action: "ENVOI_JOUEURS",
        actor,
        meta: JSON.parse(JSON.stringify(meta)),
      },
    });
    throw new Error(e instanceof Error ? e.message : String(e));
  }

  await prisma.auditLog.create({
    data: {
      action: "ENVOI_JOUEURS",
      actor,
      meta: JSON.parse(JSON.stringify(meta)),
    },
  });

  revalidatePath("/affaires/envoi");
  revalidatePath("/clubs");
}

// Brique C9 (spec clubs v3.1 §4-ter) — flux n°3 « Animateurs » : les
// contacts balisés « Animateur Club » du CRM alimentent le tampon
// AnimateurPotentiel DE LA BASE DU JEU (D-CLB0b : écriture directe via le
// second client Prisma prismaJeu, aucune sync, aucun HTTP). Idempotence
// par zohoContactId : un contact re-poussé MET À JOUR sa fiche SANS
// toucher au statut du tampon (DISPONIBLE/EN_POSTE/ÉCARTÉ), à la
// disponibilité (saisie dans ADM-1) ni aux clubs animés (R-CLB-11 :
// jamais supprimé). Un contact sans email est ignoré (login du futur BO
// animateur) ; un contact sans dept part avec dept null (badge « à
// compléter dans Zoho », affectation dept impossible). Chaque passage
// est journalisé (AuditLog ENVOI_ANIMATEURS + AnimateurPushLog), succès
// comme échec.

export async function envoyerAnimateursAuJeu(): Promise<void> {
  const session = await auth();
  if (!session) throw new Error("Session expirée : reconnectez-vous.");
  const actor = session.user?.name ?? "administrateur";

  let meta: Record<string, unknown> = {};
  let crees = 0;
  let misAJour = 0;
  let sansEmail = 0;
  let sansDept = 0;
  let conflits = 0;
  let totaux = 0;
  try {
    const contacts = await lireAnimateursBalises();
    totaux = contacts.length;
    const jeu = prismaJeu();
    for (const p of contacts) {
      if (!p.email) {
        sansEmail++;
        continue;
      }
      if (!p.departement) sansDept++;
      const existant = await jeu.animateurPotentiel.findUnique({
        where: { zohoContactId: p.zohoContactId },
      });
      // Mise à jour de la fiche SANS toucher au statut ni à la
      // disponibilité ni aux clubs animés (R-CLB-11).
      const data = {
        nom: p.nom,
        prenom: p.prenom,
        email: p.email,
        codeDept: p.departement,
      };
      try {
        if (existant) {
          await jeu.animateurPotentiel.update({
            where: { zohoContactId: p.zohoContactId },
            data,
          });
          misAJour++;
        } else {
          await jeu.animateurPotentiel.create({
            data: { zohoContactId: p.zohoContactId, ...data },
          });
          crees++;
        }
      } catch {
        // Email déjà porté par un autre contact (contrainte @unique) : le
        // contact est écarté du flux, compté, le reste continue.
        conflits++;
        continue;
      }
      // Journal du contrat : la ligne suit le DERNIER payload envoyé.
      await prisma.animateurPushLog.upsert({
        where: { zohoContactId: p.zohoContactId },
        create: { zohoContactId: p.zohoContactId, payload: JSON.parse(JSON.stringify(p)) },
        update: { payload: JSON.parse(JSON.stringify(p)), pushedAt: new Date() },
      });
    }
    meta = { totaux, crees, misAJour, sansEmail, sansDept, conflits };
  } catch (e) {
    meta = {
      totaux,
      crees,
      misAJour,
      sansEmail,
      sansDept,
      conflits,
      erreur: e instanceof Error ? e.message : String(e),
    };
    await prisma.auditLog.create({
      data: {
        action: "ENVOI_ANIMATEURS",
        actor,
        meta: JSON.parse(JSON.stringify(meta)),
      },
    });
    throw new Error(e instanceof Error ? e.message : String(e));
  }

  await prisma.auditLog.create({
    data: {
      action: "ENVOI_ANIMATEURS",
      actor,
      meta: JSON.parse(JSON.stringify(meta)),
    },
  });

  revalidatePath("/affaires/envoi");
  revalidatePath("/clubs/animateurs");
}
