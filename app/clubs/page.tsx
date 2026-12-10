import { redirect } from "next/navigation";

// L'onglet « Clubs » de la première couche ouvre directement son
// premier écran de pilotage : depuis la fusion v3.1 (« BO Zoho
// fusionné avec la carte »), la carte des clubs CLB-1 vit sur
// l'écran d'accueil (/affaires) et la sous-navigation ClubsTabs
// couvre le tampon des joueurs (CLB-4), les animateurs (ADM-1) et
// la console d'affectation (CLB-6) — /clubs redirige donc vers le
// tampon des joueurs.

export default function ClubsPage() {
  redirect("/clubs/joueurs");
}
