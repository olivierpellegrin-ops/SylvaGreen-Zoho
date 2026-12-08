"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AffaireSelect from "./AffaireSelect";
import DiligenceButton from "./DiligenceButton";
import ProgressionAnalyse, { ZERO, type AnalyseVue } from "./ProgressionAnalyse";

// Orchestrateur de l'écran BOA-4 (client). Le lancement de la due diligence
// passe par la ROUTE API /api/lancer-analyse et non par un <form action> :
// une action serveur en vol figeait la page (les rafraîchissements restent
// en file jusqu'à la fin de l'action). Ici :
// - AU CLIC : reset IMMÉDIAT de la progression (setState direct dans le
//   gestionnaire de clic, le chemin le plus court possible), bouton orange
//   verrouillé, sélecteur verrouillé ;
// - PENDANT LE VOL : sonde fetch() toutes les 2 s vers
//   /api/analyse-en-cours (ligne AuditLog ANALYSE mise à jour étape par
//   étape) : badges et barre avancent en direct ;
// - À LA FIN (ligne close) : router.refresh() rafraîchit les listes, hors
//   de toute action serveur donc appliqué immédiatement.

export default function DiligencePanel({
  analyse,
  options,
  aucune,
  volServeur,
  libelleAgent,
}: {
  analyse: AnalyseVue | null;
  options: { id: string; label: string; nom: string }[];
  aucune: boolean;
  volServeur: boolean;
  libelleAgent: string;
}) {
  const router = useRouter();
  const tete = options[0]?.id ?? "";
  const [choix, setChoix] = useState(tete);
  const [live, setLive] = useState<AnalyseVue | null>(null);
  const [enVol, setEnVol] = useState(false);
  const montee = useRef(true);
  const verrou = useRef(false);

  // Le sélecteur suit la TÊTE des candidats à chaque rafraîchissement
  // serveur (la prochaine affaire à analyser), SANS écraser un choix
  // manuel encore valide : si le choix courant n'existe plus dans la liste
  // (affaire traitée qui quitte le sélecteur, affaire devenue incomplète),
  // on retombe sur la tête.
  useEffect(() => {
    setChoix((c) => (options.some((o) => o.id === c) ? c : tete));
  }, [tete, options]);

  useEffect(() => {
    montee.current = true;
    return () => {
      montee.current = false;
    };
  }, []);

  const lancer = () => {
    if (verrou.current || enVol || volServeur || !choix) return;
    verrou.current = true;
    setEnVol(true);
    const nomChoisi = options.find((o) => o.id === choix)?.nom ?? null;
    setLive({ ...ZERO, affaire: nomChoisi }); // reset immédiat, affaire déjà nommée
    const depart = Date.now();
    let vuEnVol = false;
    let fini = false;

    const terminer = (vue: AnalyseVue | null) => {
      if (fini) return;
      fini = true;
      clearInterval(timer);
      verrou.current = false;
      setEnVol(false);
      setLive(vue);
      // Le sélecteur avance IMMÉDIATEMENT à l'affaire suivante DANS LA
      // LISTE, sans attendre le rafraîchissement serveur (plusieurs
      // secondes en dev) : c'est l'option d'APRÈS celle qui vient d'être
      // traitée, pas la tête — on peut traiter une Nième affaire choisie
      // manuellement, la suivante dans l'ordre reste la bonne. Si la
      // traitée était la dernière, le choix devient vide et l'effet de
      // liste retombera sur la tête au rafraîchissement.
      const indice = options.findIndex((o) => o.id === choix);
      setChoix(indice >= 0 ? options[indice + 1]?.id ?? "" : "");
      router.refresh();
    };

    const timer = setInterval(async () => {
      if (!montee.current) {
        clearInterval(timer);
        return;
      }
      try {
        const r = await fetch("/api/analyse-en-cours", { cache: "no-store" });
        if (r.ok) {
          const d = (await r.json()) as AnalyseVue;
          if (d && d.enCours) {
            // Ligne d'audit réellement en vol : progression en direct.
            vuEnVol = true;
            setLive(d);
          } else if (vuEnVol || Date.now() - depart > 10_000) {
            // Ligne close : l'analyse est finie. Si l'on n'a JAMAIS vu de
            // ligne en vol (lancement impossible, erreur avant journal),
            // on rend la main sans écraser l'affichage.
            terminer(vuEnVol ? d : null);
          }
        }
      } catch {
        /* sonde tolérante : on réessaie au tick suivant */
      }
      if (Date.now() - depart > 300_000) terminer(null); // garde anti-crash
    }, 2000);

    // Lancement de l'analyse côté serveur, en parallèle de la sonde. Les
    // erreurs survenues AVANT la création de la ligne d'audit (session
    // expirée, affaire introuvable) ne sont visibles que dans cette
    // réponse : on les affiche directement dans le panneau.
    fetch("/api/lancer-analyse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ affaireId: choix }),
    })
      .then(async (r) => {
        const d = (await r.json().catch(() => null)) as { erreur?: string } | null;
        if (d && typeof d.erreur === "string" && !fini && !vuEnVol) {
          const a = new Date().toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
          });
          terminer({ ...ZERO, at: a, affaire: nomChoisi, enCours: false, erreur: d.erreur });
        }
      })
      .catch(() => {
        /* réseau coupé : la garde temporelle de la sonde reprend la main */
      });
  };

  return (
    <>
      <div className="toolbar">
        <AffaireSelect value={choix} options={options} onChange={setChoix} disabled={enVol} />
        <DiligenceButton
          pending={enVol}
          disabled={aucune || volServeur || !choix}
          onClick={lancer}
        />
        <span className="pill">Agent : agent-bénéficiaires · Sources : Zoho + Pappers /entreprise</span>
      </div>
      {/* Écran propre quand plus RIEN n'est analysable : aucun historique
          parasite (ancien échec, vieille note) ne reste affiché tant qu'aucune
          affaire n'est sélectionnable. Le résultat d'une analyse qui vient de
          finir (live) reste affiché jusqu'au changement d'écran ; le panneau
          historique revient dès qu'une candidate réapparaît. */}
      {aucune && !enVol && !live && !volServeur ? (
        <div className="demo-note">
          Toutes les affaires analysables ont été traitées : aucune affaire en attente
          d'analyse. Le sélecteur se remplira à nouveau après une MAJ Zoho (nouvelle
          affaire balisée « Carbon-Stop », ou affaire existante rendue obsolète par une
          MAJ) puis un clic sur « Synchroniser ».
        </div>
      ) : (
        <ProgressionAnalyse vue={live ?? analyse} libelleAgent={libelleAgent} />
      )}
    </>
  );
}
