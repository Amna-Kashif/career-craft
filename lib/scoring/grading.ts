/** Deterministic grading for objective questions and result aggregation. Pure functions. */

export type ObjectiveQuestion =
  | { type: "mcq_single" | "mcq_multi"; maxMarks: number; correctOptionIds: string[]; optionIds: string[] }
  | { type: "true_false"; maxMarks: number; correct: boolean }
  | { type: "numerical"; maxMarks: number; value: number; tolerance: number };

export type AnswerInput = { optionIds?: string[]; bool?: boolean; number?: number | null; text?: string };

export type GradeOutcome = { awarded: number; isCorrect: boolean; answered: boolean };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function numericMatches(given: number, expected: number, tolerance: number): boolean {
  if (!Number.isFinite(given)) return false;
  // Floating-point slack so 0.1 + 0.2 style inputs are not marked wrong at zero tolerance.
  const eps = Math.max(1e-9, Math.abs(expected) * 1e-9);
  return Math.abs(given - expected) <= Math.max(0, tolerance) + eps;
}

export function gradeObjective(q: ObjectiveQuestion, a: AnswerInput | undefined): GradeOutcome {
  if (q.type === "true_false") {
    if (typeof a?.bool !== "boolean") return { awarded: 0, isCorrect: false, answered: false };
    const correct = a.bool === q.correct;
    return { awarded: correct ? q.maxMarks : 0, isCorrect: correct, answered: true };
  }
  if (q.type === "numerical") {
    if (typeof a?.number !== "number" || !Number.isFinite(a.number)) return { awarded: 0, isCorrect: false, answered: false };
    const correct = numericMatches(a.number, q.value, q.tolerance);
    return { awarded: correct ? q.maxMarks : 0, isCorrect: correct, answered: true };
  }
  // Only ids that belong to this question count; anything else is ignored.
  const chosen = [...new Set((a?.optionIds ?? []).filter((id) => q.optionIds.includes(id)))];
  if (chosen.length === 0) return { awarded: 0, isCorrect: false, answered: false };
  const correctSet = new Set(q.correctOptionIds);
  if (q.type === "mcq_single") {
    const correct = chosen.length === 1 && correctSet.has(chosen[0]);
    return { awarded: correct ? q.maxMarks : 0, isCorrect: correct, answered: true };
  }
  // Multi-answer: partial credit = (correct picks − wrong picks) / number of correct options, floored at 0.
  const hits = chosen.filter((id) => correctSet.has(id)).length;
  const wrong = chosen.length - hits;
  const fraction = Math.max(0, (hits - wrong) / correctSet.size);
  return { awarded: r2(q.maxMarks * fraction), isCorrect: hits === correctSet.size && wrong === 0, answered: true };
}

/** Clamps AI rubric awards to each criterion's maximum and to the question's marks. */
export function sumRubricAwards(criteria: { awarded: number; max: number }[], rubric: { points: number }[], maxMarks: number): number {
  let total = 0;
  for (let i = 0; i < rubric.length; i++) {
    const awarded = criteria[i]?.awarded ?? 0;
    total += Math.min(rubric[i].points, Math.max(0, Number.isFinite(awarded) ? awarded : 0));
  }
  return r2(Math.min(maxMarks, total));
}

export type GradedItem = { competency: string; essential: boolean; maxMarks: number; awarded: number; difficulty: number; answered: boolean };

export type AttemptOutcome = {
  score: number;
  passed: boolean;
  totalMarks: number;
  awardedMarks: number;
  answered: number;
  avgDifficulty: number;
  essentialFailures: string[];
  competencies: { competency: string; essential: boolean; awarded: number; possible: number; percent: number; avgDifficulty: number }[];
};

/**
 * Pass rule: overall score ≥ passingScore AND every essential competency that carried at least
 * `minEssentialMarks` marks in this attempt scored ≥ minEssentialScore.
 */
export function computeAttemptOutcome(items: GradedItem[], passingScore: number, minEssentialScore: number, minEssentialMarks = 2): AttemptOutcome {
  const totalMarks = items.reduce((s, i) => s + i.maxMarks, 0);
  const awardedMarks = r2(items.reduce((s, i) => s + Math.min(i.maxMarks, Math.max(0, i.awarded)), 0));
  const score = totalMarks > 0 ? Math.round((awardedMarks / totalMarks) * 1000) / 10 : 0;
  const by = new Map<string, { essential: boolean; awarded: number; possible: number; diffSum: number; n: number }>();
  for (const i of items) {
    const c = by.get(i.competency) ?? { essential: false, awarded: 0, possible: 0, diffSum: 0, n: 0 };
    c.essential = c.essential || i.essential;
    c.awarded += Math.min(i.maxMarks, Math.max(0, i.awarded));
    c.possible += i.maxMarks;
    c.diffSum += i.difficulty;
    c.n += 1;
    by.set(i.competency, c);
  }
  const competencies = [...by.entries()].map(([competency, c]) => ({
    competency,
    essential: c.essential,
    awarded: r2(c.awarded),
    possible: c.possible,
    percent: c.possible > 0 ? Math.round((c.awarded / c.possible) * 1000) / 10 : 0,
    avgDifficulty: Math.round((c.diffSum / c.n) * 10) / 10,
  }));
  const essentialFailures = competencies.filter((c) => c.essential && c.possible >= minEssentialMarks && c.percent < minEssentialScore).map((c) => c.competency);
  return {
    score,
    passed: score >= passingScore && essentialFailures.length === 0,
    totalMarks,
    awardedMarks,
    answered: items.filter((i) => i.answered).length,
    avgDifficulty: items.length ? Math.round((items.reduce((s, i) => s + i.difficulty, 0) / items.length) * 10) / 10 : 0,
    essentialFailures,
    competencies,
  };
}
