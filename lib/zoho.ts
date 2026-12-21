// Client Zoho CRM (EU, API v8) — briques A3 (tampon) + A4 (compte bénéficiaire).
// Identifiants via .env : ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET / ZOHO_REFRESH_TOKEN
// (jamais committés).

const ZOHO_ACCOUNTS = "https://accounts.zoho.eu/oauth/v2/token";
const ZOHO_CRM = "https://www.zohoapis.eu/crm/v8";

export const BALISE_TAMPON = "Carbon-Stop";
export const PIPELINE_TAMPON = "Refinancement";

// Règle de cette org Zoho : toute lecture de liste EXIGE le paramètre fields.
const CHAMPS_DEALS = [
  "Deal_Name",
  "Account_Name",
  "Stage",
  "Type_de_produit",
  "Prix_d_acquisition_HT",
  "Financeur_organismes",
  "Dur_e_des_loyers",
  "Equipement_nature_et_marque",
  "Description",
  "Pipeline",
  "Tag",
  "Modified_Time",
  // Brique « Économie réelle » (17-18/12) : montage SPV chiffré par le
  // workflow chiffrer-montage-spv (coûts ×1,20 refacturés, apport 30 %,
  // client = premier investisseur, collecte club = complément).
  "Co_ts_SPV",
  "Frais_de_montage_factur_s",
  "Montant_financer",
  "Ratio_d_apport",
  "Montant_de_l_apport_SPV",
  "Apport_du_Client",
  "Collecte_en_pourcentage",
  "Montant_collect",
  // Moteur SPV (21/12, brique « vérification des calculs ») : loyers réels
  // du chiffrage — loyer mensuel CLIENT proposé, taux nominal de l'organisme
  // ACCORDÉ (alimente le calcul du loyer bancaire), valeur résiduelle
  // (option d'achat).
  "Loyer_mensuel_propos",
  "Taux_nominal_accord",
  "Valeur_r_siduelle",
].join(",");

export interface DealTampon {
  zohoDealId: string;
  name: string;
  beneficiary: string;
  // Région (Billing_State, convention CRM pour les rapports natifs) et SIREN
  // (champ SIRET du compte) du bénéficiaire, lus par id de compte en fin de
  // lireTamponZoho. Ils conditionnent le contrôle de complétude (A3-bis).
  region: string | null;
  siren: string | null;
  // C0 (spec clubs v3.1 §3) : identité géographique du compte bénéficiaire
  // pour la maille départementale des clubs. departement = 2 premiers
  // caractères du Billing_Code (code postal), fallback Account_Site —
  // BLOQUANT au même titre que la région (A3-bis). ville = Billing_City
  // (affichage fiche + carte). gps = "lat,lng" (Billing_Latitude /
  // Billing_Longitude) — NON bloquant, la carte CLB-1 mettra un marqueur
  // au centre du dept si absent.
  departement: string | null;
  ville: string | null;
  gps: string | null;
  etape: string | null;
  produit: string | null;
  amountCents: number | null;
  durationMonths: number | null;
  financeur: string | null;
  description: string | null;
  // Montage SPV « Économie réelle » : lus du deal tels que chiffrés par le
  // workflow (aucun recalcul côté back-office, Zoho reste la source de
  // vérité). Null tant que l'affaire n'est pas chiffrée.
  coutsSpvCents: number | null;
  fraisMontageCents: number | null;
  montantFinanceCents: number | null;
  ratioApportPct: number | null;
  apportSpvCents: number | null;
  apportClientCents: number | null;
  collecteClubCents: number | null;
  collectePct: number | null;
  // Moteur SPV (21/12) : loyer mensuel client tel que chiffré (champ CRM),
  // loyer mensuel BANCAIRE calculé à la synchro par annuité (voir
  // annuiteMensuelleCents) et valeur résiduelle. Null tant que l'affaire
  // n'est pas chiffrée ; AUCUN recalcul au-delà de l'annuité bancaire
  // (Zoho reste la source de vérité pour le loyer client et le taux).
  loyerClientCents: number | null;
  loyerBanqueCents: number | null;
  vrCents: number | null;
}

interface DealBrut {
  id: string;
  Deal_Name?: string | null;
  Account_Name?: { id?: string | null; name?: string | null } | null;
  Stage?: string | null;
  Type_de_produit?: string | null;
  Prix_d_acquisition_HT?: number | string | null;
  Dur_e_des_loyers?: string | null;
  Financeur_organismes?: { name?: string | null } | null;
  Equipement_nature_et_marque?: string | null;
  Description?: string | null;
  Pipeline?: string | null;
  Tag?: { name?: string | null }[] | null;
  Modified_Time?: string | null;
  Co_ts_SPV?: number | string | null;
  Frais_de_montage_factur_s?: number | string | null;
  Montant_financer?: number | string | null;
  Ratio_d_apport?: number | string | null;
  Montant_de_l_apport_SPV?: number | string | null;
  Apport_du_Client?: number | string | null;
  Collecte_en_pourcentage?: number | string | null;
  Montant_collect?: number | string | null;
  Loyer_mensuel_propos?: number | string | null;
  Taux_nominal_accord?: number | string | null;
  Valeur_r_siduelle?: number | string | null;
}

interface PageZoho {
  data?: DealBrut[];
  info?: { more_records?: boolean; next_page_token?: string | null };
}

// Jeton d'accès mis en cache au niveau du module (validité ~55 min).
let jeton: { token: string; expire: number } | null = null;

async function accessToken(): Promise<string> {
  const client_id = process.env.ZOHO_CLIENT_ID ?? "";
  const client_secret = process.env.ZOHO_CLIENT_SECRET ?? "";
  const refresh_token = process.env.ZOHO_REFRESH_TOKEN ?? "";
  if (!client_id || !client_secret || !refresh_token) {
    throw new Error(
      "Identifiants Zoho absents du .env : renseigner ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET et ZOHO_REFRESH_TOKEN."
    );
  }
  if (jeton && Date.now() < jeton.expire) return jeton.token;
  const res = await fetch(ZOHO_ACCOUNTS, {
    method: "POST",
    body: new URLSearchParams({
      refresh_token,
      client_id,
      client_secret,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Zoho : échange du refresh token refusé (HTTP ${res.status}).`);
  }
  const body = (await res.json().catch(() => null)) as
    | { access_token?: string; expires_in?: number; error?: string; error_description?: string }
    | null;
  if (!body?.access_token) {
    const cause = body?.error
      ? `${body.error}${body.error_description ? ` (${body.error_description})` : ""}`
      : "réponse sans access_token ni message d'erreur";
    throw new Error(
      `Zoho : OAuth refusé (${cause}). Vérifier dans le .env le trio ZOHO_CLIENT_ID + ZOHO_CLIENT_SECRET + ZOHO_REFRESH_TOKEN : mêmes valeurs que les secrets workspace zoho_*, un refresh token ne fonctionne qu'avec son propre client.`
    );
  }
  const dureeS = body.expires_in && body.expires_in > 400 ? body.expires_in - 300 : 3300;
  jeton = { token: body.access_token, expire: Date.now() + dureeS * 1000 };
  return jeton.token;
}

function aLaBaliseTampon(d: DealBrut): boolean {
  return (d.Tag ?? []).some(
    (t) => (t?.name ?? "").trim().toLowerCase() === BALISE_TAMPON.toLowerCase()
  );
}

// Annuité mensuelle d'un prêt (moteur SPV, 21/12) : taux nominal
// PROPORTIONNEL r/12, VR payée en sus du loyer (modèle de chiffrage validé
// le 17/12 — la convention qui reproduit le loyer organisme du calibrage
// Lesbats). Null si le capital, le taux ou la durée manquent.
function annuiteMensuelleCents(
  capitalCents: number | null,
  tauxPct: number | null,
  mois: number | null
): number | null {
  if (capitalCents == null || tauxPct == null || mois == null) return null;
  if (capitalCents <= 0 || mois <= 0) return null;
  const r = tauxPct / 100 / 12;
  if (r <= 0) return Math.round(capitalCents / mois);
  return Math.round(capitalCents * (r / (1 - Math.pow(1 + r, -mois))));
}

function versDealTampon(d: DealBrut): DealTampon {
  const prix = d.Prix_d_acquisition_HT;
  const montant = prix == null || prix === "" ? null : Math.round(Number(prix) * 100);
  // Durée des loyers : la picklist officielle du CRM est en MOIS (« 60
  // mois »), mais un chiffrage peut la saisir en ANNÉES (« 6 ans ») —
  // le premier nombre est alors CONVERTI en mois (fix du 21/12 : le
  // stock du jeu portait des durées 6 et 8, des années prises pour
  // des mois).
  const enAnnees = /\ban(s)?\b/i.test(d.Dur_e_des_loyers ?? "");
  const duree = d.Dur_e_des_loyers?.match(/(\d{1,3})/);
  const dureeMois = duree ? Number(duree[1]) * (enAnnees ? 12 : 1) : null;
  const cents = (v: number | string | null | undefined): number | null => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  };
  const pct = (v: number | string | null | undefined): number | null => {
    if (v == null || v === "") return null;
    const m = String(v).match(/(\d+(?:[.,]\d+)?)/);
    if (!m) return null;
    const n = Number(m[1].replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  // Moteur SPV (21/12) : loyers réels du chiffrage. Le loyer BANCAIRE est
  // CALCULÉ par annuité sur le prêt = montant financé − apport SPV (banque
  // 70 % du montage 30/70) ; repli du prêt sur le prix HT si le financé
  // manque. La VR et le loyer client viennent du CRM sans recalcul.
  const loyerClientCents = cents(d.Loyer_mensuel_propos);
  const vrCents = cents(d.Valeur_r_siduelle);
  const tauxAccordPct = pct(d.Taux_nominal_accord);
  const montantFinanceCents = cents(d.Montant_financer);
  const apportSpvCents = cents(d.Montant_de_l_apport_SPV);
  const pretBancaireCents =
    montantFinanceCents !== null && apportSpvCents !== null
      ? montantFinanceCents - apportSpvCents
      : montant != null && apportSpvCents !== null
        ? montant - apportSpvCents
        : null;
  const loyerBanqueCents = annuiteMensuelleCents(
    pretBancaireCents,
    tauxAccordPct,
    dureeMois
  );
  return {
    zohoDealId: String(d.id),
    name: d.Deal_Name?.trim() || "—",
    beneficiary: d.Account_Name?.name?.trim() || "—",
    region: null, // rempli depuis le compte dans lireTamponZoho
    siren: null, // rempli depuis le compte dans lireTamponZoho
    departement: null, // rempli depuis le compte dans lireTamponZoho (C0)
    ville: null, // rempli depuis le compte dans lireTamponZoho (C0)
    gps: null, // rempli depuis le compte dans lireTamponZoho (C0)
    etape: d.Stage?.trim() || null,
    produit: d.Type_de_produit?.trim() || null,
    amountCents: montant != null && Number.isFinite(montant) ? montant : null,
    durationMonths: dureeMois,
    financeur: d.Financeur_organismes?.name?.trim() || null,
    description: d.Equipement_nature_et_marque?.trim() || d.Description?.trim() || null,
    coutsSpvCents: cents(d.Co_ts_SPV),
    fraisMontageCents: cents(d.Frais_de_montage_factur_s),
    montantFinanceCents: cents(d.Montant_financer),
    ratioApportPct: pct(d.Ratio_d_apport),
    apportSpvCents: cents(d.Montant_de_l_apport_SPV),
    apportClientCents: cents(d.Apport_du_Client),
    collecteClubCents: cents(d.Montant_collect),
    collectePct: pct(d.Collecte_en_pourcentage),
    loyerClientCents,
    loyerBanqueCents,
    vrCents,
  };
}

/**
 * Lit le tampon Zoho : Deals balisés « Carbon-Stop » du pipeline « Refinancement ».
 * Les Deals sont listés par pages (200/fetch) puis filtrés côté serveur :
 * l'API ne lit pas les rapports natifs et la balise n'est pas requêtable.
 */
export async function lireTamponZoho(): Promise<DealTampon[]> {
  const token = await accessToken();
  const tampon: DealTampon[] = [];
  const comptesIds: string[] = [];
  let params: Record<string, string> = {
    fields: CHAMPS_DEALS,
    per_page: "200",
    page: "1",
  };
  for (let garde = 0; garde < 25; garde++) {
    const url = `${ZOHO_CRM}/Deals?${new URLSearchParams(params).toString()}`;
    const res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      cache: "no-store",
    });
    if (res.status === 204) break;
    if (!res.ok) {
      throw new Error(`Zoho : lecture des affaires refusée (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as PageZoho;
    for (const d of body.data ?? []) {
      if (!aLaBaliseTampon(d)) continue;
      if ((d.Pipeline ?? "") !== PIPELINE_TAMPON) continue;
      tampon.push(versDealTampon(d));
      comptesIds.push(String(d.Account_Name?.id ?? ""));
    }
    if (!body.info?.more_records) break;
    const pageToken = body.info.next_page_token;
    if (pageToken) {
      params = { fields: CHAMPS_DEALS, per_page: "200", page_token: pageToken };
    } else if (params.page) {
      params = {
        fields: CHAMPS_DEALS,
        per_page: "200",
        page: String(Number(params.page) + 1),
      };
    } else {
      break;
    }
  }
  // Région (Billing_State), SIREN (champ SIRET) et identité géographique
  // C0 (departement/ville/gps) du compte bénéficiaire : ces données vivent
  // sur le COMPTE, pas sur l'affaire. Lecture silencieusement tolérante :
  // un refus (compte absent, scope Accounts manquant) laisse la valeur
  // vide et ne fait jamais échouer la synchro — l'affaire sera alors
  // marquée incomplète (contrôle de complétude A3-bis, dept bloquant
  // depuis C0).
  const comptes = new Map<
    string,
    {
      region: string | null;
      siren: string | null;
      departement: string | null;
      ville: string | null;
      gps: string | null;
    }
  >();
  for (const id of new Set(comptesIds.filter(Boolean))) {
    comptes.set(id, await identiteGeoDuCompte(id));
  }
  tampon.forEach((t, i) => {
    const c = comptes.get(comptesIds[i]);
    t.region = c?.region ?? null;
    t.siren = c?.siren ?? null;
    t.departement = c?.departement ?? null;
    t.ville = c?.ville ?? null;
    t.gps = c?.gps ?? null;
  });
  return tampon;
}

/**
 * Région (Billing_State, convention SylvaGreen, cf. rapports natifs Zoho),
 * SIREN (champ SIRET, 9 premiers chiffres) et identité géographique C0 du
 * compte bénéficiaire : departement (2 premiers caractères du Billing_Code,
 * fallback Account_Site), ville (Billing_City), gps ("lat,lng" depuis
 * Billing_Latitude/Billing_Longitude). Nulls silencieux en cas de refus :
 * l'affaire sera marquée incomplète par le contrôle de complétude de la
 * synchro (A3-bis) — le departement y est bloquant comme la région, le gps
 * ne l'est jamais (marqueur au centre du dept côté carte).
 */
async function identiteGeoDuCompte(
  compteId: string
): Promise<{
  region: string | null;
  siren: string | null;
  departement: string | null;
  ville: string | null;
  gps: string | null;
}> {
  try {
    const token = await accessToken();
    const res = await fetch(
      `${ZOHO_CRM}/Accounts/${compteId}?fields=Billing_State,SIRET,Billing_Code,Account_Site,Billing_City,Billing_Latitude,Billing_Longitude`,
      {
        headers: { Authorization: `Zoho-oauthtoken ${token}` },
        cache: "no-store",
      }
    );
    if (!res.ok)
      return { region: null, siren: null, departement: null, ville: null, gps: null };
    const body = (await res.json()) as {
      data?: {
        Billing_State?: string | null;
        SIRET?: string | null;
        Billing_Code?: string | null;
        Account_Site?: string | null;
        Billing_City?: string | null;
        Billing_Latitude?: string | number | null;
        Billing_Longitude?: string | number | null;
      }[];
    };
    const c = body.data?.[0];
    const sirenChiffres = String(c?.SIRET ?? "").replace(/\D/g, "");
    const deptBrut = String(c?.Billing_Code ?? "").trim() || String(c?.Account_Site ?? "").trim();
    const deptMatch = deptBrut.match(/^(\d{2})/);
    const lat = Number(c?.Billing_Latitude);
    const lng = Number(c?.Billing_Longitude);
    const gpsValide =
      c?.Billing_Latitude != null &&
      c?.Billing_Latitude !== "" &&
      c?.Billing_Longitude != null &&
      c?.Billing_Longitude !== "" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng);
    return {
      region: c?.Billing_State?.trim() || null,
      siren: sirenChiffres.length >= 9 ? sirenChiffres.slice(0, 9) : null,
      departement: deptMatch ? deptMatch[1] : null,
      ville: c?.Billing_City?.trim() || null,
      gps: gpsValide ? `${lat},${lng}` : null,
    };
  } catch {
    return { region: null, siren: null, departement: null, ville: null, gps: null };
  }
}

// ---------------------------------------------------------------------------
// Brique A4 — lecture du COMPTE bénéficiaire de l'affaire.
// Convention SylvaGreen : le champ SIRET du CRM porte le SIREN (9 chiffres) ;
// Billing_State = région (cf. topic zoho-crm-prospection).

const CHAMPS_COMPTES = [
  "Account_Name",
  "Billing_State",
  "SIRET",
  "Industry",
  "Annual_Revenue",
  "Employees",
].join(",");

export interface CompteTampon {
  zohoAccountId: string;
  nom: string;
  region: string | null;
  siren: string | null;
  industry: string | null;
  chiffreAffaires: number | null; // Annual_Revenue, parsé
  effectif: number | null; // Employees, parsé
}

interface CompteBrut {
  id: string;
  Account_Name?: string | null;
  Billing_State?: string | null;
  SIRET?: string | null;
  Industry?: string | null;
  Annual_Revenue?: string | number | null;
  Employees?: string | number | null;
}

function nombreZoho(v: string | number | null | undefined): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const nettoye = String(v ?? "").replace(/[^\d.]/g, "");
  if (!nettoye) return null;
  const n = Number(nettoye);
  return Number.isFinite(n) ? n : null;
}

/**
 * Cherche le compte bénéficiaire par nom EXACT (le Deal importé porte le nom
 * du compte, pas son id). Utilisé par la due diligence A4 pour SIREN + région.
 */
export async function chercherCompte(nom: string): Promise<CompteTampon | null> {
  const token = await accessToken();
  const url = `${ZOHO_CRM}/Accounts/search?criteria=${encodeURIComponent(
    `(Account_Name:equals:${nom})`
  )}&fields=${CHAMPS_COMPTES}`;
  const res = await fetch(url, {
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Zoho : lecture du compte bénéficiaire refusée (HTTP ${res.status}).`);
  }
  const body = (await res.json()) as { data?: CompteBrut[] };
  const c = (body.data ?? [])[0];
  if (!c) return null;
  const sirenChiffres = String(c.SIRET ?? "").replace(/\D/g, "");
  return {
    zohoAccountId: String(c.id),
    nom: c.Account_Name?.trim() || nom,
    region: c.Billing_State?.trim() || null,
    siren: sirenChiffres.length >= 9 ? sirenChiffres.slice(0, 9) : null,
    industry: c.Industry?.trim() || null,
    chiffreAffaires: nombreZoho(c.Annual_Revenue),
    effectif: nombreZoho(c.Employees),
  };
}

// ---------------------------------------------------------------------------
// Brique C5 (spec clubs v3.1 §4) — flux n°2 « Joueurs » : lecture des
// CONTACTS balisés « Club Investisseur » du CRM. La balise est posée À LA
// MAIN dans Zoho (demande explicite d'Olivier, cf. README — c'est la seule
// modification CRM du flux, les leads viendront plus tard avec la
// prospection réseaux sociaux). Comme pour le tampon deals, la balise
// n'est pas requêtable : les contacts sont listés par pages puis filtrés
// côté serveur.

export const BALISE_JOUEURS = "Club Investisseur";

const CHAMPS_CONTACTS = [
  "Last_Name",
  "First_Name",
  "Email",
  "Mailing_City",
  "Mailing_Zip",
  "Mailing_State",
  "Lead_Source",
  "Phone",
  "Mobile",
  "Tag",
].join(",");

// Payload du contrat JoueurPushLog (spec §4.1) : zohoContactId = clé
// d'idempotence, email = clé de rapprochement avec le compte Player du
// jeu, departement (2 premiers caractères du code postal, validé INSEE)
// = maille départementale des clubs — un contact sans dept part quand
// même (dept null, badge « à compléter dans Zoho », R-CLB-7 : inaffectable
// en actif), sans email est IGNORÉ (aucune clé de rapprochement).
export interface PayloadJoueur {
  zohoContactId: string;
  nom: string;
  prenom: string | null;
  email: string;
  departement: string | null;
  ville: string | null;
  region: string | null;
  source: string | null;
}

interface ContactBrut {
  id: string;
  Last_Name?: string | null;
  First_Name?: string | null;
  Email?: string | null;
  Mailing_City?: string | null;
  Mailing_Zip?: string | null;
  Mailing_State?: string | null;
  Lead_Source?: string | null;
  Phone?: string | null;
  Mobile?: string | null;
  Tag?: { name?: string | null }[] | null;
}

interface PageContacts {
  data?: ContactBrut[];
  info?: { more_records?: boolean; next_page_token?: string | null };
}

const DEPT_INSEE = /^(0[1-9]|[1-8]\d|9[0-5]|2A|2B)$/;

function versPayloadJoueur(c: ContactBrut): PayloadJoueur {
  const cp = String(c.Mailing_Zip ?? "").trim();
  const deptBrut = cp.match(/^([0-9A-B]{2})/);
  return {
    zohoContactId: String(c.id),
    nom: c.Last_Name?.trim() || "—",
    prenom: c.First_Name?.trim() || null,
    email: String(c.Email ?? "").trim(),
    departement: deptBrut && DEPT_INSEE.test(deptBrut[1]) ? deptBrut[1] : null,
    ville: c.Mailing_City?.trim() || null,
    region: c.Mailing_State?.trim() || null,
    source: c.Lead_Source?.trim() || null,
  };
}

/**
 * Lit les contacts balisés « Club Investisseur » (flux n°2, tampon de
 * joueurs potentiels). Retourne AUSSI les contacts sans email : c'est
 * l'envoi (lib/actions.ts envoyerJoueursAuJeu) qui les ignore et les
 * compte — l'écran garde ainsi la visibilité sur l'ensemble balisé.
 */
export async function lireInvestisseursBalises(): Promise<PayloadJoueur[]> {
  const token = await accessToken();
  const lus: PayloadJoueur[] = [];
  let params: Record<string, string> = {
    fields: CHAMPS_CONTACTS,
    per_page: "200",
    page: "1",
  };
  for (let garde = 0; garde < 25; garde++) {
    const url = `${ZOHO_CRM}/Contacts?${new URLSearchParams(params).toString()}`;
    const res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      cache: "no-store",
    });
    if (res.status === 204) break;
    if (!res.ok) {
      throw new Error(`Zoho : lecture des contacts refusée (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as PageContacts;
    for (const c of body.data ?? []) {
      const balise = (c.Tag ?? []).some(
        (t) => (t?.name ?? "").trim().toLowerCase() === BALISE_JOUEURS.toLowerCase()
      );
      if (!balise) continue;
      lus.push(versPayloadJoueur(c));
    }
    if (!body.info?.more_records) break;
    const pageToken = body.info.next_page_token;
    if (pageToken) {
      params = { fields: CHAMPS_CONTACTS, per_page: "200", page_token: pageToken };
    } else if (params.page) {
      params = {
        fields: CHAMPS_CONTACTS,
        per_page: "200",
        page: String(Number(params.page) + 1),
      };
    } else {
      break;
    }
  }
  return lus;
}

// ---------------------------------------------------------------------------
// Brique C9 (spec clubs v3.1 §4-ter) — flux n°3 « Animateurs » : même
// mécanique que le flux n°2, avec la balise « Animateur Club » posée à la
// main sur la fiche contact du candidat (demande explicite d'Olivier,
// cf. README). L'email est le login du futur BO animateur (C10) ; le
// téléphone et la géolocalisation (dept/région/ville) déterminent les
// clubs auxquels il est affectable (dept par défaut, région au besoin).

export const BALISE_ANIMATEURS = "Animateur Club";

// Payload du contrat AnimateurPushLog (spec §4-ter) : zohoContactId =
// clé d'idempotence, email = login du futur BO animateur (brique C10),
// departement (2 premiers caractères du code postal, validé INSEE) =
// territoire d'affectation par défaut. Un contact sans email est IGNORÉ
// (aucune clé de login), sans dept part avec dept null (badge « à
// compléter dans Zoho »).
export interface PayloadAnimateur {
  zohoContactId: string;
  nom: string;
  prenom: string | null;
  email: string;
  telephone: string | null;
  departement: string | null;
  ville: string | null;
  region: string | null;
}

function versPayloadAnimateur(c: ContactBrut): PayloadAnimateur {
  const cp = String(c.Mailing_Zip ?? "").trim();
  const deptBrut = cp.match(/^([0-9A-B]{2})/);
  return {
    zohoContactId: String(c.id),
    nom: c.Last_Name?.trim() || "—",
    prenom: c.First_Name?.trim() || null,
    email: String(c.Email ?? "").trim(),
    telephone: c.Phone?.trim() || c.Mobile?.trim() || null,
    departement: deptBrut && DEPT_INSEE.test(deptBrut[1]) ? deptBrut[1] : null,
    ville: c.Mailing_City?.trim() || null,
    region: c.Mailing_State?.trim() || null,
  };
}

/**
 * Lit les contacts balisés « Animateur Club » (flux n°3, tampon des
 * animateurs potentiels). Retourne AUSSI les contacts sans email : c'est
 * l'envoi (lib/actions.ts envoyerAnimateursAuJeu) qui les ignore et les
 * compte — l'écran garde ainsi la visibilité sur l'ensemble balisé.
 */
export async function lireAnimateursBalises(): Promise<PayloadAnimateur[]> {
  const token = await accessToken();
  const lus: PayloadAnimateur[] = [];
  let params: Record<string, string> = {
    fields: CHAMPS_CONTACTS,
    per_page: "200",
    page: "1",
  };
  for (let garde = 0; garde < 25; garde++) {
    const url = `${ZOHO_CRM}/Contacts?${new URLSearchParams(params).toString()}`;
    const res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      cache: "no-store",
    });
    if (res.status === 204) break;
    if (!res.ok) {
      throw new Error(`Zoho : lecture des contacts refusée (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as PageContacts;
    for (const c of body.data ?? []) {
      const balise = (c.Tag ?? []).some(
        (t) => (t?.name ?? "").trim().toLowerCase() === BALISE_ANIMATEURS.toLowerCase()
      );
      if (!balise) continue;
      lus.push(versPayloadAnimateur(c));
    }
    if (!body.info?.more_records) break;
    const pageToken = body.info.next_page_token;
    if (pageToken) {
      params = { fields: CHAMPS_CONTACTS, per_page: "200", page_token: pageToken };
    } else if (params.page) {
      params = {
        fields: CHAMPS_CONTACTS,
        per_page: "200",
        page: String(Number(params.page) + 1),
      };
    } else {
      break;
    }
  }
  return lus;
}
