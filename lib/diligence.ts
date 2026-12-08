// Agent-bénéficiaires (brique A4, arbitrage D3) : due diligence d'UNE affaire.
// Agent Mistral DÉDIÉ, embarqué ici (system prompt + appel API) : sa mission
// est de qualifier l'affaire et le risque encouru à investir dans CETTE
// affaire. Il n'évalue JAMAIS le profil investisseur (rôle de l'agent
// investisseurs). 8 postes pondérés /20, note ENTIÈRE (D7), rapport argumenté
// par poste, aucun chiffre inventé : les données manquantes sont signalées
// dans l'argument et pénalisent prudemment le poste.

const MISTRAL_API = "https://api.mistral.ai/v1/chat/completions";

// Ordre et intitulés FIGÉS (grille validée par Olivier, canvas criteres-due-diligence).
export const CRITERES: { nom: string; description: string }[] = [
  {
    nom: "Solvabilité et santé financière",
    description:
      "Comptes Pappers (3 exercices), EBITDA, scoring, procédures collectives",
  },
  {
    nom: "Éligibilité produit SylvaGreen Capital",
    description:
      "Adéquation CB/capital/participatif sur équipement bois-énergie",
  },
  {
    nom: "Adéquation du montant et du montage",
    description: "Montant vs capacité, cohérence du montage pressenti",
  },
  {
    nom: "Qualité du dirigeant / gouvernance",
    description: "Expérience, continuité, gouvernance du bénéficiaire",
  },
  {
    nom: "Secteur et positionnement marché",
    description: "Dynamique du secteur, position concurrentielle",
  },
  {
    nom: "Zone géographique et clubs",
    description: "Maillage des clubs investisseurs (region du contrat jeu)",
  },
  {
    nom: "Garanties et sûretés",
    description: "Sûretés envisageables, nantissement, caution",
  },
  {
    nom: "Facteurs ESG forêt-bois",
    description: "Impact carbone, image filière forêt-bois",
  },
];

export const POIDS_DEFAUT = [4, 3, 2, 2, 2, 2, 2, 3];

export interface PosteDiligence {
  nom: string;
  score: number;
  max: number;
  argument: string;
}

export interface ResultatDiligence {
  note: number;
  postes: PosteDiligence[];
  synthese: string;
  modele: string;
}

export interface DossierDiligence {
  affaire: {
    name: string;
    beneficiary: string;
    etape: string | null;
    produit: string | null;
    financeur: string | null;
    montantEuros: number | null;
    dureeMois: number | null;
    description: string | null;
  };
  compte: {
    region: string | null;
    industry: string | null;
    chiffreAffairesEuros: number | null;
    effectif: number | null;
  };
  pappers: {
    denomination: string | null;
    etat: string | null;
    formeJuridique: string | null;
    dateCreation: string | null;
    region: string | null;
    dirigeants: { nom: string; qualite: string | null; age: number | null }[];
    finances: { annee: number | null; ca: number | null; resultatNet: number | null; ebitda: number | null }[];
    proceduresCollectives: number;
    scoring: { note: string | null; score: number | null; probabiliteDefaillance1an: number | null; risque: string | null } | null;
    scoringStatut: "ok" | "indisponible";
  };
}

function systemPrompt(poids: number[]): string {
  const postes = CRITERES.map(
    (c, i) => `${i + 1}. ${c.nom} — poids ${poids[i]} — ${c.description}`
  ).join("\n");
  return `Tu es l'agent-bénéficiaires de SylvaGreen Capital, chargé de la due diligence d'une affaire d'investissement bois-énergie (crédit-bail ou montage participatif sur un équipement de scierie ou d'industriel du bois, dispositif Carbon Stop / pipeline Refinancement).

MISSION : qualifier l'affaire et le risque encouru à investir dans CETTE affaire (santé du bénéficiaire, pertinence du projet, risque du montage). Tu n'évalues JAMAIS le profil ou la capacité d'un investisseur : c'est le rôle d'un autre agent.

NOTATION : ${CRITERES.length} postes pondérés :
${postes}

RÈGLES :
- Chaque poste reçoit un score ENTIER de 0 au poids indiqué, fondé UNIQUEMENT sur les données du dossier fourni.
- Aucune invention : si une donnée est absente ou indisponible, dis-le explicitement dans l'argument et note prudemment (au maximum la moitié du poids si le poste est entièrement muet ; 0 si l'absence est inquiétante, ex. procédure collective en cours).
- Une procédure collective en cours, une société cessée ou un scoring très défavorable doivent fortement pénaliser le poste 1.
- La note finale est la somme des scores des postes : un entier entre 0 et 20.
- Style : factuel, concret, en français ; chaque argument cite les données chiffrées utilisées (2-3 phrases).

RÉPONSE : réponds UNIQUEMENT un objet JSON (aucun texte autour) de la forme exacte :
{"postes":[{"nom":"<intitulé exact du poste>","score":<entier 0..poids>,"max":<poids>,"argument":"<2-3 phrases>"}, ... 8 postes dans l'ordre],"note":<somme entière>,"synthese":"<3-4 phrases de lecture d'ensemble>"}`;
}

// Le champ message.content de l'API Mistral n'est PAS toujours une chaîne :
// selon le modèle, c'est un TABLEAU de morceaux ({"type":"thinking",...} puis
// {"type":"text","text":...}). On aplatit en ne gardant que les parties texte.
function aplatirContenu(brut: unknown): string {
  if (typeof brut === "string") return brut;
  if (Array.isArray(brut)) {
    return brut
      .map((part) => {
        if (typeof part === "string") return part;
        if (
          part &&
          typeof part === "object" &&
          typeof (part as { text?: unknown }).text === "string"
        )
          return (part as { text: string }).text;
        return "";
      })
      .join("");
  }
  if (
    brut &&
    typeof brut === "object" &&
    typeof (brut as { text?: unknown }).text === "string"
  )
    return (brut as { text: string }).text;
  return brut == null ? "" : String(brut);
}

function extraireJson(texte: string): unknown {
  const t = texte.trim().replace(/^```(json)?/i, "").replace(/```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const debut = t.indexOf("{");
    const fin = t.lastIndexOf("}");
    if (debut >= 0 && fin > debut) {
      try {
        return JSON.parse(t.slice(debut, fin + 1));
      } catch {
        /* tranche encore invalide : réponse coupée en plein JSON */
      }
    }
    throw new Error(
      "Réponse de l'agent illisible ou tronquée (JSON incomplet) : relancer l'analyse."
    );
  }
}

/**
 * Lance la due diligence : dossier complet (Zoho + Pappers) → note /20 + rapport.
 * Clé API via MISTRAL_API_KEY ; modèle via MISTRAL_MODEL (défaut mistral-large-latest).
 * Les poids des 8 postes viennent de CriteriaConfig (A6 : modulables).
 * Appel à effort de raisonnement « low » (génération brève et fiable) avec
 * UNE relance automatique : un dossier pauvre en données faisait dériver le
 * temps de réflexion à effort par défaut et la réponse arrivait coupée en
 * cours de corps (« Unexpected end of JSON input »), le 08/12 sur SAV-001.
 */
export async function noterDiligence(
  d: DossierDiligence,
  poids: number[] = POIDS_DEFAUT
): Promise<ResultatDiligence> {
  const key = process.env.MISTRAL_API_KEY ?? "";
  if (!key) {
    throw new Error(
      "MISTRAL_API_KEY absente du .env : créer une clé API Mistral (console.mistral.ai) dédiée au back-office."
    );
  }
  const modele = process.env.MISTRAL_MODEL || "mistral-large-latest";
  let erreur: unknown = null;
  for (let essai = 0; essai < 2; essai++) {
    try {
      return await appelAgent(d, poids, key, modele);
    } catch (e) {
      erreur = e;
    }
  }
  throw erreur instanceof Error ? erreur : new Error(String(erreur));
}

async function appelAgent(
  d: DossierDiligence,
  poids: number[],
  key: string,
  modele: string
): Promise<ResultatDiligence> {
  const res = await fetch(MISTRAL_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: modele,
      temperature: 0.2,
      // Effort de raisonnement VOLONTAIREMENT « low » (valeurs acceptées par
      // l'API : high / medium / low). Sur un dossier pauvre, l'effort par
      // défaut fait dériver le temps de réflexion (plusieurs minutes) et la
      // réponse finit coupée en cours de corps ; la grille de notation est
      // assez explicite pour se passer d'un long raisonnement.
      reasoning_effort: "low",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt(poids) },
        { role: "user", content: JSON.stringify(d, null, 2) },
      ],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Agent-bénéficiaires : appel Mistral refusé (HTTP ${res.status})${detail ? ` — ${detail.slice(0, 200)}` : ""}.`
    );
  }
  let b: {
    choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  };
  try {
    b = (await res.json()) as {
      choices?: { message?: { content?: unknown }; finish_reason?: string }[];
    };
  } catch {
    // Corps coupé en cours de route (génération très longue, passerelle
    // instable) : le JSON du corps est incomplet, on ne laisse JAMAIS
    // remonter l'erreur brute « Unexpected end of JSON input ».
    throw new Error(
      "Agent-bénéficiaires : réponse de l'agent coupée avant la fin (corps JSON incomplet) : l'analyse peut être relancée."
    );
  }
  if (b.choices?.[0]?.finish_reason === "length") {
    throw new Error(
      "Agent-bénéficiaires : réponse de l'agent tronquée (limite de tokens atteinte) : l'analyse peut être relancée."
    );
  }
  const contenu = aplatirContenu(b.choices?.[0]?.message?.content);
  const brut = extraireJson(contenu) as {
    postes?: { nom?: unknown; score?: unknown; argument?: unknown }[];
    note?: unknown;
    synthese?: unknown;
  };

  // Mise en ordre + garde-fous : les postes sont réalignés sur CRITERES,
  // les scores bornés au poids, la note recalculée = somme (jamais laissée au modèle).
  const postes: PosteDiligence[] = CRITERES.map((c, i) => {
    const p = (brut.postes ?? []).find(
      (x) => String(x.nom ?? "").trim().toLowerCase() === c.nom.toLowerCase()
    ) ?? (brut.postes ?? [])[i];
    const max = poids[i];
    const score = Math.max(0, Math.min(max, Math.round(Number(p?.score ?? 0) || 0)));
    return {
      nom: c.nom,
      score,
      max,
      argument:
        typeof p?.argument === "string" && p.argument.trim()
          ? p.argument.trim()
          : "Argument non fourni par l'agent.",
    };
  });
  const note = Math.max(0, Math.min(20, postes.reduce((s, p) => s + p.score, 0)));
  const synthese =
    typeof brut.synthese === "string" && brut.synthese.trim()
      ? brut.synthese.trim()
      : "Synthèse non fournie par l'agent.";

  return { note, postes, synthese, modele };
}
