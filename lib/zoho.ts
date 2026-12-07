// Accès Zoho CRM (EU, API v8) — playbook du topic zoho-crm-prospection.
// - Échange refresh token -> access token avec cache 50 min (leçon 401 en
//   cascade : JAMAIS de cache de token sans TTL).
// - Le refresh token n'expire pas tant qu'il n'est pas révoqué.
// - Les credentials vivent dans l'environnement, jamais en base ni dans le repo.

const ZOHO_ACCOUNTS = "https://accounts.zoho.eu";
const ZOHO_API = "https://www.zohoapis.eu";
const TOKEN_TTL_MS = 50 * 60 * 1000;

let cache: { token: string; ts: number } | null = null;

export function zohoConfigured(): boolean {
  return Boolean(
    process.env.ZOHO_CLIENT_ID &&
    process.env.ZOHO_CLIENT_SECRET &&
    process.env.ZOHO_REFRESH_TOKEN
  );
}

export async function accessToken(): Promise<string> {
  if (cache && Date.now() - cache.ts < TOKEN_TTL_MS) return cache.token;
  const params = new URLSearchParams({
    refresh_token: process.env.ZOHO_REFRESH_TOKEN!,
    client_id: process.env.ZOHO_CLIENT_ID!,
    client_secret: process.env.ZOHO_CLIENT_SECRET!,
    grant_type: "refresh_token",
  });
  const res = await fetch(`${ZOHO_ACCOUNTS}/oauth/v2/token?${params.toString()}`, {
    method: "POST",
    cache: "no-store",
  });
  const body = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !body.access_token) {
    throw new Error(`Zoho token : ${body.error ?? res.status}`);
  }
  cache = { token: body.access_token, ts: Date.now() };
  return body.access_token;
}

async function apiGet<T>(path: string, params: URLSearchParams): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${ZOHO_API}${path}?${params.toString()}`, {
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Zoho ${path} : ${res.status} ${text.slice(0, 200)}`);
  }
  return JSON.parse(text) as T;
}

export interface ZohoDeal {
  id: string;
  Deal_Name?: string | { name?: string };
  Stage?: string;
  Amount?: number | string | null; // euros Zoho (pas des centimes)
  Type?: string | null;
  Description?: string | null;
  Account_Name?: { id?: string; name?: string } | null;
}

export interface ZohoCompte {
  id: string;
  nom: string;
  region: string | null; // Billing_State
  siren: string | null;
}

function dealName(d: ZohoDeal): string {
  if (typeof d.Deal_Name === "string") return d.Deal_Name;
  return d.Deal_Name?.name ?? "Affaire sans nom";
}

// Deals balisés « Carbon-Stop » (l'API ne lit pas les rapports natifs, la
// balise fait foi — arbitrage D1/D8). Pagination 200.
export async function chercherDealsBalise(tag: string): Promise<ZohoDeal[]> {
  const out: ZohoDeal[] = [];
  let page = 1;
  for (;;) {
    const params = new URLSearchParams({
      criteria: `(Tag:equals:${tag})`,
      per_page: "200",
      page: String(page),
    });
    const body = await apiGet<{ data?: ZohoDeal[] }>(
      "/crm/v8/Deals/search",
      params
    );
    const data = body.data ?? [];
    out.push(...data);
    if (data.length < 200) break;
    page++;
  }
  return out;
}

// Fiche compte bénéficiaire : nom, région (Billing_State), SIREN.
export async function ficheCompte(id: string): Promise<ZohoCompte | null> {
  const params = new URLSearchParams({
    fields: "Account_Name,Billing_State,SIRET",
  });
  try {
    const body = await apiGet<{ data?: { Account_Name?: string; Billing_State?: string; SIRET?: string }[] }>(
      `/crm/v8/Accounts/${id}`,
      params
    );
    const a = body.data?.[0];
    if (!a) return null;
    const siren = a.SIRET ? String(a.SIRET).replace(/\D/g, "").slice(0, 9) : null;
    return { id, nom: a.Account_Name ?? "—", region: a.Billing_State ?? null, siren: siren && siren.length === 9 ? siren : null };
  } catch {
    return null;
  }
}

export function montantCents(amount: ZohoDeal["Amount"]): number | null {
  if (amount === null || amount === undefined || amount === "") return null;
  const euros = typeof amount === "number" ? amount : Number(String(amount).replace(",", "."));
  if (!Number.isFinite(euros)) return null;
  return Math.round(euros * 100);
}

export { dealName };
