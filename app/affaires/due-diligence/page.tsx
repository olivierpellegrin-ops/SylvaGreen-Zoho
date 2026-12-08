import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import BoHeader from "@/components/bo/BoHeader";
import DiligenceButton from "@/components/bo/DiligenceButton";
import AutoRefresh from "@/components/bo/AutoRefresh";
import AffaireSelect from "@/components/bo/AffaireSelect";
import ProgressionAnalyse from "@/components/bo/ProgressionAnalyse";
import { CRITERES } from "@/lib/diligence";
import { derniereAnalyse, listAffaires } from "@/lib/data";
import { lancerDiligence } from "@/lib/actions";

// BOA-4 : lancement due diligence (agent-bénéficiaires + Pappers).
export default async function DueDiligencePage() {
  const session = await auth();
  if (!session) redirect("/login");

  const affaires = await listAffaires();
  const analyse = await derniereAnalyse();

  // Analysables : NOUVELLE d'abord, puis ANALYSEE (obsolète en priorité),
  // puis ANALYSEE saines. Une SELECTIONNEE obsolète reste relançable.
  // Jamais ENVOYEE ni ARCHIVEE.
  // Les affaires INCOMPLÈTES (SIREN ou région manquants, contrôle de
  // complétude A3-bis) sont ÉCARTÉES : elles réapparaissent d'elles-mêmes
  // après réparation Zoho + Synchroniser.
  const eligibles = affaires.filter(
    (a) => a.etat === "NOUVELLE" || a.etat === "ANALYSEE" || (a.etat === "SELECTIONNEE" && a.obsolete)
  );
  const candidates = eligibles
    .filter((a) => !a.incomplete)
    .sort((a, b) => {
      const rang = (x: typeof a) => (x.etat === "NOUVELLE" ? 0 : x.obsolete ? 1 : 2);
      return rang(a) - rang(b);
    });
  const ecartees = eligibles.filter((a) => a.incomplete);
  const aucune = candidates.length === 0;

  const enCours = Boolean(analyse?.enCours);

  return (
    <>
      <BoHeader who={session.user?.name ?? "Administrateur"} />
      <div className="bo-frame">
        <h1>
          Due diligence IA{" "}
          <small>agent-bénéficiaires + Pappers — 8 postes pondérés, note entière /20</small>
        </h1>
        <div className="card">
          <form action={lancerDiligence}>
            <div className="toolbar">
              <AffaireSelect
                value={candidates[0]?.id ?? ""}
                options={candidates.map((a) => ({
                  id: a.id,
                  label: `${a.etat === "NOUVELLE" ? "🆕 " : a.obsolete ? "↻ obsolète — " : "↻ "}${a.name} — ${a.beneficiary}`,
                }))}
              />
              <DiligenceButton disabled={aucune || enCours} />
              <span className="pill">Agent : agent-bénéficiaires · Sources : Zoho + Pappers /entreprise</span>
            </div>
            <AutoRefresh actif={enCours} />
            <ProgressionAnalyse
              analyse={analyse}
              libelleAgent={`Scoring des ${CRITERES.length} postes par l'agent`}
            />
          </form>
          {ecartees.length > 0 && (
            <div className="demo-note">
              ⚠ {ecartees.length} affaire(s) écartée(s) de la due diligence :{" "}
              {ecartees.map((a) => `${a.name} (${a.manquants.join(" + ")} manquant)`).join(", ")} —
              compléter la fiche du compte dans Zoho (champs SIRET et Billing_State) puis cliquer
              « Synchroniser ».
            </div>
          )}
        </div>
        <div className="demo-note">
          Une affaire analysée passe R-STAT-1 → R-STAT-2 (NOUVELLE → ANALYSÉE). Toute MAJ Zoho
          repasse l&apos;analyse en obsolète et permet une relance. L&apos;agent-bénéficiaires ne
          doit JAMAIS évaluer le profil investisseur (rôle de l&apos;agent investisseurs).
        </div>
      </div>
    </>
  );
}
