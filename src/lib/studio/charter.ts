/*
 * Content Studio — the context charter (CONTENT_STUDIO_SPEC.md §2). Pure (no imports): shared by the
 * charter editor, the generation prompts and the automatic context check. Edited in the Studio; every
 * save is a new version (src/lib/studio/service.ts), and each generated activity records the version
 * it was made with.
 */

export const SETTINGS = ["local_francophone", "regional_anglophone", "abroad"] as const;
export type Setting = (typeof SETTINGS)[number];
export const SETTING_LABEL: Record<Setting, string> = {
  local_francophone: "At home (francophone West Africa)",
  regional_anglophone: "Anglophone neighbours (Accra, Lagos…)",
  abroad: "Business trip abroad",
};

export const VARIETIES = ["us", "uk", "au", "ca", "west_african", "international"] as const;
export type Variety = (typeof VARIETIES)[number];
export const VARIETY_LABEL: Record<Variety, string> = {
  us: "American",
  uk: "British",
  au: "Australian",
  ca: "Canadian",
  west_african: "West African (Ghana, Nigeria)",
  international: "International (non-native speakers)",
};

export const COUNTRY_NAME: Record<string, string> = {
  BF: "Burkina Faso",
  CI: "Côte d'Ivoire",
  SN: "Senegal",
  ML: "Mali",
  TG: "Togo",
  BJ: "Benin",
  NE: "Niger",
  GN: "Guinea",
  GH: "Ghana",
  NG: "Nigeria",
  SL: "Sierra Leone",
  LR: "Liberia",
  US: "United States",
  GB: "United Kingdom",
  AU: "Australia",
  CA: "Canada",
  BE: "Belgium",
  CH: "Switzerland",
  NL: "Netherlands",
};

export type Charter = {
  /** Target share of each setting (0–1, summing to 1). */
  settingTargets: Record<Setting, number>;
  /** Main countries (ISO codes) of the local setting. */
  countries: string[];
  cities: { local: string[]; regional: string[]; abroad: string[] };
  transport: { allowedLocal: string[]; abroadOnly: string[] };
  food: string[];
  drinks: string[];
  currencies: { local: string; abroad: string[] };
  sectors: string[];
  situations: string[];
  localNames: string[];
  /** Holidays, seasons, communication habits… one fact per line. */
  dailyLife: string[];
  /** What must never appear (checked automatically). */
  forbidden: string[];
  /** Words that mustn't appear in the local setting (deterministic check): infrastructure, weather, Western defaults. */
  notLocalWords: string[];
  /** Free text: tone, values, what Coach Ish wants to pass on. */
  guidelines: string;
};

export const DEFAULT_CHARTER: Charter = {
  settingTargets: { local_francophone: 0.7, regional_anglophone: 0.15, abroad: 0.15 },
  countries: ["BF", "CI", "SN", "ML", "TG", "BJ", "NE", "GN"],
  cities: {
    local: ["Ouagadougou", "Bobo-Dioulasso", "Abidjan", "Yamoussoukro", "Dakar", "Bamako", "Lomé", "Cotonou", "Niamey", "Conakry"],
    regional: ["Accra", "Kumasi", "Lagos", "Abuja", "Freetown", "Monrovia"],
    abroad: ["New York", "Washington DC", "London", "Manchester", "Sydney", "Toronto", "Brussels", "Geneva", "Amsterdam"],
  },
  transport: {
    allowedLocal: [
      "motorbike taxi (zémidjan in Cotonou and Lomé)",
      "own motorbike",
      "shared taxi (green taxis in Ouagadougou, woro-woro in Abidjan)",
      "minibus (gbaka in Abidjan, Sotrama in Bamako, car rapide in Dakar)",
      "city bus",
      "bush taxi and intercity coach",
      "car with a driver (common for NGOs)",
      "ride-hailing app (depending on the city)",
      "regional flight",
      "the TER commuter train in Dakar only",
    ],
    abroadOnly: ["tram", "subway / underground / metro", "commuter ferry", "bike-sharing", "snow on the road"],
  },
  food: ["riz gras", "tô", "attiéké", "alloco", "garba", "thiéboudienne", "yassa", "mafé", "fonio", "brochettes", "grilled chicken (poulet braisé)", "grilled fish", "foutou", "akassa", "pâte"],
  drinks: ["bissap", "ginger juice", "dêguê", "ataya tea", "café Touba", "sachet or bottled water"],
  currencies: { local: "FCFA (XOF; GNF in Guinea)", abroad: ["USD", "GBP", "EUR", "AUD", "CAD"] },
  sectors: [
    "NGOs and development projects",
    "donors and foundations",
    "banks and microfinance",
    "agribusiness and cooperatives",
    "start-ups",
    "telecoms",
    "mining",
    "solar energy",
    "public health",
    "hotels and hospitality",
    "public administration and international organisations",
    "import-export trade",
    "aviation",
  ],
  situations: [
    "a report to a donor",
    "a video call with headquarters in Washington or London",
    "welcoming a delegation",
    "negotiating with a Ghanaian supplier",
    "a call for tenders",
    "a trade fair",
    "presenting results",
    "managing a project delay",
    "recruiting",
    "a training workshop",
  ],
  localNames: ["Ouédraogo", "Kaboré", "Traoré", "Koné", "Diallo", "Ndiaye", "Sow", "Kouassi", "Yao", "Agbodjan", "Hounkpatin", "Issoufou", "Aïcha", "Moussa", "Fatou", "Awa", "Ibrahim", "Mariam", "Koffi", "Adjoa"],
  dailyLife: [
    "Places to eat: maquis, hotel restaurant, company canteen, lunch break at the office, a welcome dinner for a delegation.",
    "Money: FCFA amounts that are realistic (a meal at a maquis is not a meal in London); mobile money, cash, bank transfer; abroad: dollars, pounds, euros, exchange rates, expense reports.",
    "Communication: WhatsApp (messages and voice notes) is a normal work channel; phone calls; video calls (Zoom, Teams, Meet); email for formal matters.",
    "Real life, without pity: power cuts, an unstable connection (« Sorry, my connection dropped »), a generator, a meeting moved to another time.",
    "Climate: dry season, rainy season, harmattan, strong heat. No snow and no winter in the local setting.",
    "Calendar: Tabaski, Ramadan, Maouloud, Christmas, Easter, national holidays, Friday prayer, local office hours.",
    "Time zones (great for scheduling exercises): Burkina, Côte d'Ivoire, Senegal, Mali, Togo, Guinea, Ghana = GMT (UTC+0); Benin, Niger, Nigeria = UTC+1; London = UTC+0 / +1 in summer; US East Coast = UTC−5 / −4 in summer; Sydney = UTC+10 / +11 in summer.",
    "English speakers have names plausible for their country.",
    "Abroad is taught as preparing a business trip: visa and formalities, airport and passport control, subway and tram, hotel, conference, business dinner, tipping, card payment, cold weather, networking. The learner is always a professional on a mission, never a migrant in difficulty.",
  ],
  forbidden: [
    "infrastructure that doesn't exist in the setting (tram, subway, snow… in the local setting)",
    "Western food, holidays and references presented as the norm (Thanksgiving, peanut-butter sandwiches…) outside the abroad setting",
    "an inconsistent currency (dollars in a maquis in Ouagadougou)",
    "alcohol as the default drink (a mixed Muslim and Christian audience: a soft drink by default)",
    "clichés, pity, exoticism, humour based on stereotypes",
    "divisive topics: politics, religion presented in a polemical way, armed conflicts",
    "real brands or real people",
    "copies of existing tests: every piece of content is original",
    "African characters shown as people needing help: they lead, decide, negotiate and have the field expertise",
  ],
  notLocalWords: ["tram", "tramway", "subway", "underground", "metro", "snow", "snowing", "winter coat", "ski", "thanksgiving", "peanut butter", "dollar", "dollars", "$", "pound sterling", "beer", "wine", "whisky", "cocktail"],
  guidelines:
    "Learners must recognise themselves in every exercise. They learn English to work from home with English speakers, and sometimes to travel. Start from their city, food, transport, money, calendar and job, and bring English-speaking partners into it. Explaining their own reality in English to a foreign partner is a skill in its own right (« We call it a woro-woro, it's a shared taxi »). Vary the countries from one exercise to the next: the programme must not become only Burkinabè or only Ivorian.",
};

const list = (v: unknown, max = 60, len = 200) =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [])
    .map((x) => String(x ?? "").trim().slice(0, len))
    .filter(Boolean)
    .slice(0, max);

/** Cleans a charter sent by the editor (missing parts fall back on the default charter). */
export function cleanCharter(raw: unknown): Charter {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Charter, unknown>> & Record<string, unknown>;
  const d = DEFAULT_CHARTER;
  const t = (r.settingTargets ?? {}) as Partial<Record<Setting, unknown>>;
  const nums = SETTINGS.map((s) => Math.max(0, Number(t[s] ?? d.settingTargets[s]) || 0));
  const sum = nums.reduce((a, b) => a + b, 0) || 1;
  const cities = (r.cities ?? {}) as Partial<Charter["cities"]>;
  const transport = (r.transport ?? {}) as Partial<Charter["transport"]>;
  const cur = (r.currencies ?? {}) as Partial<Charter["currencies"]>;
  const orDefault = <T>(v: T[], dflt: T[]) => (v.length ? v : dflt);
  return {
    settingTargets: Object.fromEntries(SETTINGS.map((s, i) => [s, Math.round((nums[i] / sum) * 100) / 100])) as Record<Setting, number>,
    countries: orDefault(list(r.countries, 30, 10).map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)), d.countries),
    cities: {
      local: orDefault(list(cities.local), d.cities.local),
      regional: orDefault(list(cities.regional), d.cities.regional),
      abroad: orDefault(list(cities.abroad), d.cities.abroad),
    },
    transport: { allowedLocal: orDefault(list(transport.allowedLocal), d.transport.allowedLocal), abroadOnly: list(transport.abroadOnly) },
    food: list(r.food),
    drinks: list(r.drinks),
    currencies: { local: String(cur.local ?? d.currencies.local).trim().slice(0, 80) || d.currencies.local, abroad: orDefault(list(cur.abroad, 10, 10), d.currencies.abroad) },
    sectors: list(r.sectors),
    situations: list(r.situations),
    localNames: list(r.localNames, 100, 60),
    dailyLife: list(r.dailyLife, 40, 600),
    forbidden: list(r.forbidden, 40, 300),
    notLocalWords: list(r.notLocalWords, 100, 40).map((w) => w.toLowerCase()),
    guidelines: String(r.guidelines ?? "").trim().slice(0, 4000),
  };
}

/** The charter as text for the generation and review prompts. */
export function charterText(c: Charter): string {
  const pct = (s: Setting) => `${Math.round(c.settingTargets[s] * 100)} %`;
  const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  return [
    "## Settings (every piece of content has one)",
    `- local_francophone (${pct("local_francophone")}): the learner is at home (Ouagadougou, Abidjan, Dakar…). English speakers come to them: calls, video calls, emails, partner visits, donor missions, foreign clients. At Beginner level, prefer this setting.`,
    `- regional_anglophone (${pct("regional_anglophone")}): working with or in the anglophone neighbours (Accra, Lagos, Freetown, Monrovia): missions, trade fairs, cross-border partnerships.`,
    `- abroad (${pct("abroad")}): a business trip to the US, the UK, Europe or Australia (airport, hotel, subway, conference, business dinner). More frequent at higher levels.`,
    `## Countries (local setting)\n${c.countries.map((k) => COUNTRY_NAME[k] ?? k).join(", ")}`,
    `## Cities\nLocal: ${c.cities.local.join(", ")}\nAnglophone neighbours: ${c.cities.regional.join(", ")}\nAbroad: ${c.cities.abroad.join(", ")}`,
    `## Transport\nLocal and regional settings: ${c.transport.allowedLocal.join("; ")}.\nOnly abroad (taught as travel vocabulary): ${c.transport.abroadOnly.join("; ")}.`,
    c.food.length || c.drinks.length ? `## Food and drinks\nDishes: ${c.food.join(", ")}\nDrinks: ${c.drinks.join(", ")}` : "",
    `## Money\nLocal: ${c.currencies.local}. Abroad: ${c.currencies.abroad.join(", ")}.`,
    c.sectors.length ? `## Priority sectors\n${c.sectors.join("; ")}` : "",
    c.situations.length ? `## Typical situations\n${bullets(c.situations)}` : "",
    c.localNames.length ? `## Local names to vary\n${c.localNames.join(", ")}` : "",
    c.dailyLife.length ? `## Daily life\n${bullets(c.dailyLife)}` : "",
    c.forbidden.length ? `## Never\n${bullets(c.forbidden)}` : "",
    c.guidelines ? `## Coach Ish's guidelines\n${c.guidelines}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Deterministic part of the context check (§5.3): words that mustn't appear in the local setting
 * (tram, snow, dollars in a maquis…). Returns each word found once, with the sentence around it.
 */
export function forbiddenHits(text: string, setting: Setting | "", c: Charter): { word: string; quote: string }[] {
  if (setting !== "local_francophone") return [];
  const out: { word: string; quote: string }[] = [];
  for (const w of c.notLocalWords) {
    const re = w === "$" ? /\$\s?\d[\d,.]*/ : new RegExp(`\\b${escape(w)}\\b`, "i");
    const m = text.match(re);
    if (!m || m.index === undefined) continue;
    const start = Math.max(0, text.lastIndexOf("\n", m.index) + 1, m.index - 80);
    const endNl = text.indexOf("\n", m.index);
    const end = Math.min(endNl === -1 ? text.length : endNl, m.index + m[0].length + 80);
    out.push({ word: w, quote: text.slice(start, end).trim() });
  }
  return out;
}
