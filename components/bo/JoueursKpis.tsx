// KPI du tampon joueurs (brique C6, écrans CLB-4 et CLB-6) : une ligne
// de compteurs partagée par le tampon et la console. Depuis la brique
// C8, le compteur KYC compte les joueurs du tampon dont le compte
// rapproché par email a un KYC validé (validation posée en CLB-5) :
// il matérialise la barrière du mode actif (R-CLB-10). Composant
// serveur pur, styles .clb-kpis/.clb-kpi (C2b).

export default function JoueursKpis({
  tampon,
  disponibles,
  membres,
  invitations,
  kyc,
}: {
  tampon: number;
  disponibles: number;
  membres: number;
  invitations: number;
  kyc: number;
}) {
  return (
    <div className="clb-kpis">
      <div className="clb-kpi">
        <b>{tampon}</b>
        <span>En tampon</span>
      </div>
      <div className="clb-kpi">
        <b>{disponibles}</b>
        <span>Disponibles</span>
      </div>
      <div className="clb-kpi">
        <b>{membres}</b>
        <span>Membres rattachés</span>
      </div>
      <div className="clb-kpi">
        <b>{invitations}</b>
        <span>Invitations</span>
      </div>
      <div className="clb-kpi">
        <b>{kyc}</b>
        <span>KYC validés (C8)</span>
      </div>
    </div>
  );
}
