import { listAffaires } from "@/lib/data";

// Bande de métriques du flux affaires (maquette « BO Zoho fusionné
// avec la carte », v3.1bis : les métriques du tampon s'affichent en
// bande texte entre la première couche BoHeader et la sous-navigation
// AffairesTabs). Les compteurs sont ceux de l'ancien écran d'accueil
// BOA-1 (« dernières affaires du tampon » + « actions rapides »),
// transférés ici lors de la fusion v3.1 : l'accueil devient la carte
// des clubs. Composant SERVEUR pur qui lit lui-même les compteurs
// (hors ARCHIVEE), inséré au-dessus d'AffairesTabs sur les 6 écrans.

export default async function AffairesMetrics() {
  const affaires = await listAffaires();
  const tampon = affaires.length;
  const notees = affaires.filter((a) => a.note !== null).length;
  const pretes = affaires.filter(
    (a) => a.etat === "SELECTIONNEE" || a.etat === "ENVOYEE",
  ).length;
  const envoyees = affaires.filter((a) => a.etat === "ENVOYEE").length;
  const obsoletees = affaires.filter((a) => a.obsolete).length;

  return (
    <div className="kpihero" aria-label="Métriques du flux affaires">
      <div className="kpi">
        <b>{tampon}</b>
        <span>au Tampon Zoho</span>
      </div>
      <div className="kpi">
        <b>{notees}</b>
        <span>notées (due diligence IA /20)</span>
      </div>
      <div className="kpi">
        <b>{pretes}</b>
        <span>prêtes à simuler</span>
      </div>
      <div className="kpi">
        <b>{envoyees}</b>
        <span>envoyées au jeu</span>
      </div>
      <div className="kpi">
        <b>{obsoletees}</b>
        <span>analyse obsolète</span>
      </div>
    </div>
  );
}
