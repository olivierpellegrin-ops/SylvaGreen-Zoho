import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { derniereAnalyse } from "@/lib/data";
import { lancerDiligence } from "@/lib/actions";

// Lancement de la due diligence (écran BOA-4) PAR ROUTE API et non par
// action serveur de <form> : pendant une action serveur en vol, les
// rafraîchissements restent en file jusqu'à la fin de l'action, ce qui
// gelait l'affichage de la progression. Ici la page reste libre : le
// client sonde /api/analyse-en-cours en parallèle et se rafraîchit
// lui-même à la fin. Refus si une analyse est déjà en vol. Protégée par
// la session administrateur.

export async function POST(req: Request) {
  const session = await auth();
  if (!session) {
    return NextResponse.json(
      { erreur: "session expirée : reconnectez-vous." },
      { status: 401 }
    );
  }
  const enCours = await derniereAnalyse();
  if (enCours?.enCours) {
    return NextResponse.json(
      { erreur: "une analyse est déjà en cours : attendre la fin du vol en cours." },
      { status: 409 }
    );
  }
  const corps = (await req.json().catch(() => null)) as { affaireId?: string } | null;
  const affaireId = typeof corps?.affaireId === "string" ? corps.affaireId : "";
  if (!affaireId) {
    return NextResponse.json({ erreur: "affaire à analyser manquante." }, { status: 400 });
  }
  const formData = new FormData();
  formData.set("affaireId", affaireId);
  try {
    await lancerDiligence(formData);
    return NextResponse.json({ ok: true });
  } catch (e) {
    // Échec survenu AVANT la création de la ligne d'audit (session,
    // affaire introuvable) : invisible pour la sonde, on le rend au client.
    return NextResponse.json(
      { erreur: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
