/**
 * FIFA card evaluations (cahier des modifications, request 08) — the rules,
 * shared by the API and the screens. Client-safe: no imports.
 *
 * A coach picks a position; the position decides six characteristics; each
 * characteristic is measured by two tests scored 0–100. Then, exactly as the
 * spec states:
 *
 *   characteristic = (test 1 + test 2) / 2
 *   overall        = (c1 + c2 + c3 + c4 + c5 + c6) / 6
 *
 * Values are kept exact. The card shows them rounded to whole numbers, as FIFA
 * cards do; the rounding rule is a display choice and can change without
 * touching stored evaluations.
 */

export const FIFA_POSITIONS = ["goalkeeper", "defender", "midfielder", "attacker"] as const;
export type FifaPosition = (typeof FIFA_POSITIONS)[number];

/** Outfield players: the six reference characteristics, whatever the position. */
export const FIELD_ATTRIBUTES = ["PAC", "SHO", "PAS", "DRI", "DEF", "PHY"] as const;
/** Goalkeepers. */
export const GOALKEEPER_ATTRIBUTES = ["DIV", "HAN", "KIC", "REF", "SPD", "POS"] as const;

export type FifaAttribute = (typeof FIELD_ATTRIBUTES)[number] | (typeof GOALKEEPER_ATTRIBUTES)[number];

export function attributesFor(position: FifaPosition): readonly FifaAttribute[] {
  return position === "goalkeeper" ? GOALKEEPER_ATTRIBUTES : FIELD_ATTRIBUTES;
}

/** Short position label on the card, as on FIFA cards. */
export const POSITION_ABBR: Record<FifaPosition, string> = {
  goalkeeper: "GK",
  defender: "DEF",
  midfielder: "MIL",
  attacker: "ATT",
};

/**
 * Built-in test names, used until the academy's technical staff name their own
 * (Évolution des cartes FIFA → Tests). The spec leaves the protocols to them;
 * these are reasonable starting points, not a decision.
 */
export const DEFAULT_TEST_NAMES: Record<FifaAttribute, [string, string]> = {
  PAC: ["Sprint 30 m", "Navette 5-10-5 (agilité)"],
  SHO: ["Précision de tir sur cibles", "Puissance de frappe"],
  PAS: ["Passes courtes en cible", "Passes longues en cible"],
  DRI: ["Slalom balle au pied", "Conduite de balle chronométrée"],
  DEF: ["Duel défensif 1 contre 1", "Interceptions et lecture du jeu"],
  PHY: ["Endurance (test Luc Léger)", "Détente verticale"],
  DIV: ["Plongeons côté fort", "Plongeons côté faible"],
  HAN: ["Prise de balle aérienne", "Réception de tirs"],
  KIC: ["Dégagement au pied (distance)", "Relance à la main (précision)"],
  REF: ["Réflexes à courte distance", "Arrêts en série"],
  SPD: ["Sprint 10 m", "Sortie face à un attaquant"],
  POS: ["Placement face au tireur", "Gestion de la profondeur"],
};

export interface FifaScore {
  code: FifaAttribute;
  test1: number;
  test2: number;
  /** (test1 + test2) / 2, exact. */
  value: number;
}

export function isTestScore(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
}

/**
 * The six characteristics and the overall score from twelve test results, or
 * an error naming what is missing or out of range. Every test is required: an
 * overall score from an incomplete set would not be comparable over time.
 */
export function computeEvaluation(
  position: FifaPosition,
  tests: Partial<Record<string, [unknown, unknown]>>,
): { scores: FifaScore[]; overall: number } | { error: string; attribute?: FifaAttribute } {
  const scores: FifaScore[] = [];
  for (const code of attributesFor(position)) {
    const pair = tests[code];
    if (!pair || !isTestScore(pair[0]) || !isTestScore(pair[1])) {
      return { error: "Each characteristic needs two test scores between 0 and 100", attribute: code };
    }
    scores.push({ code, test1: pair[0], test2: pair[1], value: (pair[0] + pair[1]) / 2 });
  }
  const overall = scores.reduce((sum, s) => sum + s.value, 0) / scores.length;
  return { scores, overall };
}

/** What the card shows. */
export function cardValue(n: number): number {
  return Math.round(n);
}
