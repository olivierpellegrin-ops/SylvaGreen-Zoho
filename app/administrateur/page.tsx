import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";

// Onglet « Administrateur » de la première couche (maquette « BO Zoho
// fusionné avec la carte ») : écran À VENIR — gestion des rôles
// (super admin / admin / animateurs), paramètres du jeu, bascule
// simulation / actif, régénération des codes d'activation, monitoring
// des relances email. Il arrive avec les briques d'administration du
// chantier clubs (hiérarchie super admin → admin → animateur, spec
// v3.1).

export default async function AdministrateurPage() {
  const session = await auth();
  if (!session) redirect("/login");

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Administrateur <small>rôles et paramètres du jeu — à venir</small>
        </h1>
        <div className="adm-note">
          <b>Écran à venir.</b> Gestion des rôles (super admin / admin /
          animateurs), paramètres du jeu, bascule simulation / actif,
          régénération des codes d&apos;activation, monitoring des relances
          email — la hiérarchie des rôles arrive avec les briques
          d&apos;administration du chantier clubs.
        </div>
      </div>
    </>
  );
}
