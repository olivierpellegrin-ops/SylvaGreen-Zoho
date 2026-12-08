import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { derniereAnalyse } from "@/lib/data";

// Sondage de la due diligence en vol (écran BOA-4) : renvoie la dernière
// ligne d'audit ANALYSE (enCours + étape courante + étapes faites) pour
// l'affichage en direct pendant le vol. Une route API (et non un
// router.refresh) parce qu'un rafraîchissement de page émis pendant une
// action serveur en vol reste en file jusqu'à la fin de l'action.
// Protégée par la session administrateur.

export async function GET() {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ erreur: "session expirée" }, { status: 401 });
  }
  const analyse = await derniereAnalyse();
  return NextResponse.json(analyse ?? { enCours: false });
}
