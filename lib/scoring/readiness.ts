/** Pure readiness scoring. No I/O so it can be unit-tested and explained to users verbatim. */

export type Weights = { cvRelevance: number; foundation: number; roleSkills: number; applied: number; interview: number; final: number };

export const DEFAULT_WEIGHTS: Weights = { cvRelevance: 15, foundation: 15, roleSkills: 30, applied: 25, interview: 15, final: 0 };

export type ComponentKey = keyof Weights;

export const COMPONENT_LABEL: Record<ComponentKey, string> = {
  cvRelevance: "CV relevance",
  foundation: "Foundation knowledge",
  roleSkills: "Role-specific skills",
  applied: "Applied problem-solving",
  interview: "Interview readiness",
  final: "Final assessment",
};

export const STAGE_TO_COMPONENT: Record<string, ComponentKey> = {
  profile_review: "cvRelevance",
  foundation: "foundation",
  role_skills: "roleSkills",
  applied: "applied",
  interview: "interview",
  final: "final",
};

export type Classification = { label: string; min: number; tone: "gold" | "success" | "neutral" | "warning" | "danger" };

export const CLASSIFICATIONS: Classification[] = [
  { label: "Highly Ready", min: 90, tone: "gold" },
  { label: "Job Ready", min: 80, tone: "success" },
  { label: "Developing Readiness", min: 70, tone: "neutral" },
  { label: "Needs Improvement", min: 50, tone: "warning" },
  { label: "Foundational Development Required", min: 0, tone: "danger" },
];

export function classify(score: number): Classification {
  return CLASSIFICATIONS.find((c) => score >= c.min) ?? CLASSIFICATIONS[CLASSIFICATIONS.length - 1];
}

export type ComponentInput = Partial<Record<ComponentKey, number | null>>;

export type ReadinessResult = {
  components: { key: ComponentKey; label: string; weight: number; score: number | null; status: "complete" | "pending" }[];
  /** Only set once every weighted component AND every required stage is complete. */
  overallScore: number | null;
  /** Weighted mean over completed components; null when nothing is complete. */
  provisionalScore: number | null;
  classification: string | null;
  completedWeight: number;
  totalWeight: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * @param scores  completed component scores (0-100). null/undefined = pending — never treated as zero.
 * @param allRequiredStagesComplete  true when every stage, including the final assessment, has a valid graded attempt.
 */
export function computeReadiness(weights: Weights, scores: ComponentInput, allRequiredStagesComplete: boolean): ReadinessResult {
  const keys = (Object.keys(COMPONENT_LABEL) as ComponentKey[]).filter((k) => (weights[k] ?? 0) > 0);
  const totalWeight = keys.reduce((s, k) => s + weights[k], 0);
  const components = keys.map((key) => {
    const raw = scores[key];
    const score = typeof raw === "number" && Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : null;
    return { key, label: COMPONENT_LABEL[key], weight: weights[key], score, status: score === null ? ("pending" as const) : ("complete" as const) };
  });
  const done = components.filter((c) => c.score !== null);
  const completedWeight = done.reduce((s, c) => s + c.weight, 0);
  const weighted = done.reduce((s, c) => s + c.weight * (c.score as number), 0);
  const provisionalScore = completedWeight > 0 ? r1(weighted / completedWeight) : null;
  const everythingComplete = totalWeight > 0 && done.length === components.length && allRequiredStagesComplete;
  const overallScore = everythingComplete ? r1(weighted / totalWeight) : null;
  return {
    components,
    overallScore,
    provisionalScore,
    classification: overallScore === null ? null : classify(overallScore).label,
    completedWeight,
    totalWeight,
  };
}

/** Explainable CV-to-role match: required items count double; partial matches earn half. Unverifiable items are excluded, not penalised. */
export function computeMatchScore(items: { importance: string; status: "matched" | "partial" | "missing" | "not_verifiable" }[]) {
  let earned = 0;
  let possible = 0;
  const counts = { matched: 0, partial: 0, missing: 0, not_verifiable: 0 };
  for (const it of items) {
    counts[it.status]++;
    if (it.status === "not_verifiable") continue;
    const w = it.importance === "required" ? 2 : 1;
    possible += w;
    if (it.status === "matched") earned += w;
    else if (it.status === "partial") earned += w * 0.5;
  }
  const score = possible > 0 ? r1((earned / possible) * 100) : 0;
  const explanation =
    possible > 0
      ? `${counts.matched} matched, ${counts.partial} partially matched and ${counts.missing} missing out of ${items.length - counts.not_verifiable} verifiable requirements. Required items count double; partial matches earn half credit. ${counts.not_verifiable} requirement${counts.not_verifiable === 1 ? "" : "s"} could not be verified from the CV and ${counts.not_verifiable === 1 ? "is" : "are"} excluded rather than counted against you.`
      : "None of the requirements could be verified from the CV, so no match score can be calculated yet.";
  return { score, counts, explanation, verifiable: possible > 0 };
}
