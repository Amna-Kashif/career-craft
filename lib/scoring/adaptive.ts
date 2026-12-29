import type { QuestionType } from "@/lib/ai/schemas";

/**
 * Adaptive blueprint: decides, before any AI call, which competency, question type, difficulty
 * and marks each slot gets. The AI then writes questions to fill the slots, so coverage and
 * difficulty are controlled by code and comparable across attempts.
 */

export type BlueprintCompetency = { name: string; essential: boolean };
export type CompetencyHistory = { percent: number; attempts: number };
export type Slot = { slot: number; competency: string; type: QuestionType; difficulty: number; marks: number; essential: boolean };

export const MARKS_BY_TYPE: Record<QuestionType, number> = {
  mcq_single: 1,
  mcq_multi: 2,
  true_false: 1,
  numerical: 2,
  short_answer: 4,
  scenario: 5,
  problem_solving: 5,
  code_reading: 4,
  practical_task: 6,
  case_study: 8,
};

const EXPERIENCE_ADJ: Record<string, number> = {
  Student: -0.5,
  "Fresh graduate": -0.25,
  "Entry-level": 0,
  Intermediate: 0.25,
  "Experienced professional": 0.5,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export type BlueprintInput = {
  questionCount: number;
  questionMix: Partial<Record<QuestionType, number>>;
  baseDifficulty: number;
  competencies: BlueprintCompetency[];
  /** Latest measured percent per competency for this target, if any. */
  history: Record<string, CompetencyHistory | undefined>;
  experienceLevel?: string | null;
  /** Difficulty target of the user's previous attempt at this same stage, if any. */
  previousDifficultyTarget?: number | null;
  /** Mean percent on objective vs written questions so far (null when not enough data). */
  theoryPercent?: number | null;
  appliedPercent?: number | null;
  technicalRole?: boolean;
  /** Extra weight per competency, e.g. requirements the CV claims, so claims are verified. */
  boost?: Record<string, number>;
};

export function computeDifficultyTarget(input: Pick<BlueprintInput, "baseDifficulty" | "experienceLevel" | "history" | "previousDifficultyTarget">): number {
  const measured = Object.values(input.history).filter((h): h is CompetencyHistory => Boolean(h));
  const avg = measured.length ? measured.reduce((s, h) => s + h.percent, 0) / measured.length : null;
  let target = input.baseDifficulty + (EXPERIENCE_ADJ[input.experienceLevel ?? ""] ?? 0);
  // Strong performance raises difficulty. Weak performance never lowers it below the stage base.
  if (avg !== null) target += avg >= 85 ? 0.5 : avg >= 75 ? 0.25 : 0;
  // A retake is never easier than the attempt before it.
  if (typeof input.previousDifficultyTarget === "number") target = Math.max(target, input.previousDifficultyTarget);
  return Math.round(clamp(target, 1, 5) * 100) / 100;
}

/** Expands a type mix into exactly `count` types, preserving proportions (largest remainder). */
export function expandMix(mix: Partial<Record<QuestionType, number>>, count: number): QuestionType[] {
  const entries = (Object.entries(mix) as [QuestionType, number][]).filter(([, n]) => n > 0);
  if (entries.length === 0 || count <= 0) return [];
  const total = entries.reduce((s, [, n]) => s + n, 0);
  const exact = entries.map(([t, n]) => ({ t, exact: (n / total) * count }));
  const alloc = exact.map((e) => ({ t: e.t, n: Math.floor(e.exact), rem: e.exact - Math.floor(e.exact) }));
  let left = count - alloc.reduce((s, a) => s + a.n, 0);
  for (const a of [...alloc].sort((x, y) => y.rem - x.rem)) {
    if (left <= 0) break;
    a.n++;
    left--;
  }
  return alloc.flatMap((a) => Array.from({ length: a.n }, () => a.t));
}

function weaknessWeight(c: BlueprintCompetency, h: CompetencyHistory | undefined, boost = 0): number {
  let w = 1 + (c.essential ? 0.5 : 0) + boost;
  if (!h) w += 0.5;
  else if (h.percent < 50) w += 1.5;
  else if (h.percent < 70) w += 1;
  return w;
}

/** Distributes `count` slots across competencies: everyone is covered first, then extra slots go to weaker areas. */
export function allocateCompetencies(competencies: BlueprintCompetency[], history: BlueprintInput["history"], count: number, boost: Record<string, number> = {}): BlueprintCompetency[] {
  if (competencies.length === 0 || count <= 0) return [];
  const ordered = [...competencies].sort((a, b) => Number(b.essential) - Number(a.essential) || weaknessWeight(b, history[b.name], boost[b.name]) - weaknessWeight(a, history[a.name], boost[a.name]));
  const out: BlueprintCompetency[] = ordered.slice(0, count);
  let remaining = count - out.length;
  if (remaining > 0) {
    const weights = ordered.map((c) => weaknessWeight(c, history[c.name], boost[c.name]));
    const total = weights.reduce((s, w) => s + w, 0);
    const exact = weights.map((w) => (w / total) * remaining);
    const alloc = exact.map((e, i) => ({ i, n: Math.floor(e), rem: e - Math.floor(e) }));
    let left = remaining - alloc.reduce((s, a) => s + a.n, 0);
    for (const a of [...alloc].sort((x, y) => y.rem - x.rem || x.i - y.i)) {
      if (left <= 0) break;
      a.n++;
      left--;
    }
    for (const a of alloc) for (let k = 0; k < a.n; k++) out.push(ordered[a.i]);
    remaining = 0;
  }
  return out;
}

const WRITTEN: QuestionType[] = ["short_answer", "scenario", "problem_solving", "practical_task", "case_study", "code_reading"];

export function buildBlueprint(input: BlueprintInput): { slots: Slot[]; difficultyTarget: number } {
  const difficultyTarget = computeDifficultyTarget(input);
  let types = expandMix(input.questionMix, input.questionCount);

  // Strong theory but weak application → convert up to two recall items into scenarios.
  if (typeof input.theoryPercent === "number" && typeof input.appliedPercent === "number" && input.theoryPercent >= 75 && input.appliedPercent < 60) {
    let swaps = 2;
    types = types.map((t) => (swaps > 0 && (t === "mcq_single" || t === "true_false") ? (swaps--, "scenario") : t));
  }
  // Technical roles get one code-reading item in place of a short answer.
  if (input.technicalRole) {
    const i = types.indexOf("short_answer");
    if (i >= 0) types[i] = "code_reading";
  }

  // Heavier, written items go to the weakest/essential competencies first.
  const assigned = allocateCompetencies(input.competencies, input.history, types.length, input.boost);
  const typeOrder = [...types].sort((a, b) => MARKS_BY_TYPE[b] - MARKS_BY_TYPE[a]);
  const compOrder = [...assigned].sort(
    (a, b) => weaknessWeight(b, input.history[b.name]) - weaknessWeight(a, input.history[a.name]) || a.name.localeCompare(b.name),
  );
  // Spread: avoid giving one competency all the heavy items by round-robin over distinct competencies.
  const queues = new Map<string, BlueprintCompetency[]>();
  for (const c of compOrder) queues.set(c.name, [...(queues.get(c.name) ?? []), c]);
  const rr: BlueprintCompetency[] = [];
  while (rr.length < compOrder.length) {
    for (const q of queues.values()) {
      const next = q.shift();
      if (next) rr.push(next);
    }
  }

  const offsets = [0, -1, 0, 1];
  const paired = typeOrder.map((type, i) => {
    const comp = rr[i] ?? rr[rr.length - 1] ?? { name: "General", essential: false };
    const h = input.history[comp.name];
    let d = difficultyTarget + offsets[i % offsets.length];
    if (h && h.percent >= 85) d += 1; // push demonstrated strengths harder
    if (WRITTEN.includes(type)) d = Math.max(d, 2); // written items are never pure recall
    return { competency: comp.name, essential: comp.essential, type, difficulty: clamp(Math.round(d), 1, 5), marks: MARKS_BY_TYPE[type] };
  });

  // Present objective items first, then written work, as in a conventional paper.
  const ordered = [...paired].sort((a, b) => MARKS_BY_TYPE[a.type] - MARKS_BY_TYPE[b.type]);
  return { slots: ordered.map((s, i) => ({ slot: i, ...s })), difficultyTarget };
}
