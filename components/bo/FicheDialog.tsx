"use client";

import { useRef } from "react";
import type { AffaireView } from "@/lib/data";

// BOA-3 : fiche affaire en pop-up EXCLUSIF (fermeture obligatoire pour
// réaccéder au back-office), dialog natif HTML comme en maquette.
export default function FicheDialog({ affaire }: { affaire: AffaireView }) {
  const dlg = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="btn tiny ghost" onClick={() => dlg.current?.showModal()}>
        Ouvrir
      </button>
      <dialog ref={dlg}>
        <div className="dlg-head">
          <span className="t">{affaire.name}</span>
          <em>Carbon-Stop · zohoDealId {affaire.zohoDealId}</em>
          <button className="x" onClick={() => dlg.current?.close()}>
            Fermer ✕
          </button>
        </div>
        <div className="dlg-body">
          <div className="kpis" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
            <div className="kpi">
              <div className="lab">Note</div>
              <div className="val vert">{affaire.note !== null ? `${affaire.note} /20` : "—"}</div>
            </div>
            <div className="kpi">
              <div className="lab">Montant</div>
              <div className="val">{affaire.montant}</div>
            </div>
            <div className="kpi">
              <div className="lab">Durée</div>
              <div className="val">{affaire.duree}</div>
            </div>
            <div className="kpi">
              <div className="lab">Région</div>
              <div className="val" style={{ fontSize: 16 }}>
                {affaire.region}
              </div>
            </div>
          </div>
          <div className="grid2">
            <div className="card" style={{ boxShadow: "none", border: "1.5px solid var(--line)" }}>
              <h2>Identification</h2>
              {affaire.incomplete && (
                <p>
                  <span className="badge b-bad">
                    Incomplète : {affaire.manquants.join(" + ")} manquant
                  </span>{" "}
                  compléter la fiche du compte dans Zoho (champs SIRET, Billing_State) puis
                  cliquer « Synchroniser ».
                </p>
              )}
              <table>
                <tbody>
                  <tr>
                    <td>Bénéficiaire</td>
                    <td><b>{affaire.beneficiary}</b></td>
                  </tr>
                  <tr>
                    <td>SIREN</td>
                    <td>{affaire.siren}</td>
                  </tr>
                  <tr>
                    <td>Étape Zoho</td>
                    <td>
                      {affaire.etape}{" "}
                      {affaire.obsolete && (
                        <span className="badge b-upd" style={{ marginLeft: 6 }}>
                          MAJ Zoho {affaire.majZoho}
                        </span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td>Produit pressenti</td>
                    <td>{affaire.produit}</td>
                  </tr>
                  <tr>
                    <td>Financeur</td>
                    <td><b>{affaire.financeur}</b></td>
                  </tr>
                  <tr>
                    <td>Description</td>
                    <td>{affaire.description}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="card" style={{ boxShadow: "none", border: "1.5px solid var(--line)" }}>
              <h2>Due diligence (8 postes / 20)</h2>
              {affaire.postes ? (
                affaire.postes.map((p) => (
                  <div className="rep-poste" key={p.nom}>
                    <b>{p.nom}</b>
                    <span className="sc">
                      {p.score}/{p.max}
                    </span>
                    <br />
                    {p.argument}
                  </div>
                ))
              ) : (
                <p className="pill">Affaire nouvelle : due diligence pas encore lancée.</p>
              )}
              {affaire.obsolete && (
                <p style={{ marginTop: 10 }}>
                  <span className="badge b-bad">Analyse obsolète — MAJ Zoho</span>{" "}
                  <button className="btn tiny ghost">Relancer la due diligence</button>
                </p>
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
            <button className="btn solid" onClick={() => dlg.current?.close()}>
              Sélectionner pour simulation
            </button>
            <button className="btn ghost" onClick={() => dlg.current?.close()}>
              Archiver (motif requis)
            </button>
            <button className="btn ghost" onClick={() => dlg.current?.close()}>
              Fermer
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
