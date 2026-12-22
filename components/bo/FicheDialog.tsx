"use client";

import { useRef, useState } from "react";
import type { AffaireView } from "@/lib/data";
import {
  archiverAffaire,
  enregistrerPartClub,
  selectionnerAffaire,
} from "@/lib/actions";

// BOA-3 : fiche affaire en pop-up EXCLUSIF (fermeture obligatoire pour
// réaccéder au back-office), dialog natif HTML comme en maquette.
// Brique A6 : « Sélectionner pour simulation » et « Archiver (motif requis) »
// sont de VRAIES actions serveur (selectionnerAffaire / archiverAffaire) ;
// l'archivage exige un motif. Fix 22/12 : une ENVOYEE est archivable si
// et seulement si elle est ABSENTE du stock du jeu (présence réelle lue
// par la page, null = base du jeu injoignable = refus prudent aligné
// sur le serveur).
export default function FicheDialog({
  affaire,
  presenteAuJeu,
}: {
  affaire: AffaireView;
  presenteAuJeu: boolean | null;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [archivage, setArchivage] = useState(false);
  const archivable = affaire.etat !== "ENVOYEE" || presenteAuJeu === false;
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
          {affaire.montantFinance !== "—" && (
            <div
              className="card"
              style={{ boxShadow: "none", border: "1.5px solid var(--line)", marginTop: 14 }}
            >
              <h2>Montage SPV (barème Optim., frais refacturés ×1,20)</h2>
              <table>
                <tbody>
                  <tr>
                    <td>Coûts SPV</td>
                    <td>{affaire.coutsSpv}</td>
                  </tr>
                  <tr>
                    <td>Frais de montage facturés</td>
                    <td>{affaire.fraisMontage}</td>
                  </tr>
                  <tr>
                    <td><b>Montant à financer</b></td>
                    <td><b>{affaire.montantFinance}</b></td>
                  </tr>
                  <tr>
                    <td>Ratio d&apos;apport</td>
                    <td>{affaire.ratioApport}</td>
                  </tr>
                  <tr>
                    <td>Apport SPV (dont apport client {affaire.apportClient})</td>
                    <td>{affaire.apportSpv}</td>
                  </tr>
                  <tr>
                    <td>Collecte club</td>
                    <td>
                      {affaire.collecteClub} ({affaire.collectePct} du financé)
                    </td>
                  </tr>
                  <tr>
                    <td>
                      Part club sur la marge SPV
                      <br />
                      <small>
                        {affaire.clubMarginPct !== null
                          ? `${affaire.clubMarginPct} % (surcharge par affaire)`
                          : "50 % (défaut, partage 50/50)"}
                      </small>
                    </td>
                    <td>
                      {/* Brique « part club » (21/12) : override PAR AFFAIRE,
                          vide = défaut 50. Transporté au jeu par le poussage
                          et le recalage ; le recalage régénère l'échéancier
                          des affaires déjà simulées en club. */}
                      <form
                        action={enregistrerPartClub}
                        style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
                      >
                        <input
                          type="hidden"
                          name="affaireId"
                          value={affaire.id}
                        />
                        <input
                          name="clubMarginPct"
                          type="number"
                          min={0}
                          max={100}
                          step={0.1}
                          placeholder="ex. 60 (vide = 50)"
                          defaultValue={affaire.clubMarginPct ?? ""}
                          style={{ width: 140 }}
                        />
                        <button type="submit" className="btn tiny ghost">
                          Enregistrer
                        </button>
                      </form>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
            <form action={selectionnerAffaire}>
              <input type="hidden" name="affaireId" value={affaire.id} />
              <button type="submit" className="btn solid">
                Sélectionner pour simulation
              </button>
            </form>
            {archivable ? (
              <button className="btn ghost" onClick={() => setArchivage((v) => !v)}>
                Archiver (motif requis)
              </button>
            ) : (
              <span className="pill">
                Envoyée au jeu : non archivable
                {presenteAuJeu === true ? " (encore au stock du jeu)" : ""}
              </span>
            )}
            <button className="btn ghost" onClick={() => dlg.current?.close()}>
              Fermer
            </button>
          </div>
          {archivage && archivable && (
            <form
              action={archiverAffaire}
              style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}
            >
              <input type="hidden" name="affaireId" value={affaire.id} />
              <input
                name="raison"
                placeholder="Motif de l'archivage (obligatoire)"
                style={{ flex: 1, minWidth: 220 }}
              />
              <button type="submit" className="btn ghost">
                Confirmer l&apos;archivage
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
