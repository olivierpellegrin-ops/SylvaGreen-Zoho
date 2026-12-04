import { redirect } from "next/navigation";
import { auth, signOut } from "@/lib/auth";

// BOA-1 squelette (brique A0). Les KPIs réels et les 3 listes arrivent en A1.
export default async function AffairesPage() {
  const session = await auth();
  if (!session) redirect("/login");

  return (
    <div className="bo-frame">
      <div className="bo-header">
        <span className="logo">
          SYLVAGREEN CAPITAL <em>· Gestion des affaires</em>
        </span>
        <span className="who">{session.user?.name ?? "Administrateur"}</span>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        >
          <button type="submit">Déconnexion</button>
        </form>
      </div>

      <div className="kpis">
        <div className="kpi"><div className="lab">Tampon Zoho</div><div className="val">—</div></div>
        <div className="kpi"><div className="lab">Notées</div><div className="val">—</div></div>
        <div className="kpi"><div className="lab">À simuler</div><div className="val">—</div></div>
        <div className="kpi"><div className="lab">Envoyées au jeu</div><div className="val">—</div></div>
        <div className="kpi"><div className="lab">Analyses obsolètes</div><div className="val">—</div></div>
      </div>

      <div className="card">
        <h2>Brique A0 en place</h2>
        <p>
          Socle technique et login « administrateur » opérationnels. Prochaine brique A1 : modèle
          de données complet (Affaire, DueDiligence, GamePushLog, CriteriaConfig) et les 3 listes
          en squelette avec les affaires de démonstration Lesbats, BGI et Gonnachon.
        </p>
      </div>
    </div>
  );
}
