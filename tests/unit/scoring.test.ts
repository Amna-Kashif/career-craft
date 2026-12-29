import { describe, expect, it } from "vitest";
import { buildBlueprint, computeDifficultyTarget, expandMix, MARKS_BY_TYPE } from "@/lib/scoring/adaptive";
import { computeAttemptOutcome, gradeObjective, numericMatches, sumRubricAwards } from "@/lib/scoring/grading";
import { canStartStage, computeStageStatuses } from "@/lib/scoring/progression";
import { classify, computeMatchScore, computeReadiness, DEFAULT_WEIGHTS } from "@/lib/scoring/readiness";

describe("readiness score calculation", () => {
  it("is the weighted mean of completed components once every stage is complete", () => {
    const r = computeReadiness(DEFAULT_WEIGHTS, { cvRelevance: 60, foundation: 80, roleSkills: 70, applied: 90, interview: 50 }, true);
    // (15*60 + 15*80 + 30*70 + 25*90 + 15*50) / 100
    expect(r.overallScore).toBe(72);
    expect(r.classification).toBe("Developing Readiness");
    expect(r.components.every((c) => c.status === "complete")).toBe(true);
  });

  it("never treats a pending component as zero and withholds the final score", () => {
    const r = computeReadiness(DEFAULT_WEIGHTS, { cvRelevance: 60, foundation: 80, roleSkills: null }, false);
    expect(r.overallScore).toBeNull();
    expect(r.classification).toBeNull();
    expect(r.provisionalScore).toBe(70); // (15*60 + 15*80) / 30
    expect(r.components.find((c) => c.key === "roleSkills")).toMatchObject({ score: null, status: "pending" });
  });

  it("withholds the final score until all required stages are complete even if weighted components are", () => {
    const r = computeReadiness(DEFAULT_WEIGHTS, { cvRelevance: 60, foundation: 80, roleSkills: 70, applied: 90, interview: 50 }, false);
    expect(r.overallScore).toBeNull();
    expect(r.provisionalScore).toBe(72);
  });

  it("excludes zero-weight components and honours administrator weights", () => {
    const r = computeReadiness({ ...DEFAULT_WEIGHTS, final: 20 }, { cvRelevance: 100, foundation: 100, roleSkills: 100, applied: 100, interview: 100, final: 40 }, true);
    expect(r.components).toHaveLength(6);
    expect(r.overallScore).toBe(90); // (100*100 + 20*40) / 120
    expect(computeReadiness(DEFAULT_WEIGHTS, {}, false).components.some((c) => c.key === "final")).toBe(false);
  });

  it("classifies on the documented boundaries", () => {
    expect(classify(90).label).toBe("Highly Ready");
    expect(classify(89.9).label).toBe("Job Ready");
    expect(classify(80).label).toBe("Job Ready");
    expect(classify(79.9).label).toBe("Developing Readiness");
    expect(classify(70).label).toBe("Developing Readiness");
    expect(classify(69.9).label).toBe("Needs Improvement");
    expect(classify(50).label).toBe("Needs Improvement");
    expect(classify(49.9).label).toBe("Foundational Development Required");
  });

  it("does not penalise requirements that cannot be verified from the CV", () => {
    const a = computeMatchScore([
      { importance: "required", status: "matched" },
      { importance: "required", status: "missing" },
    ]);
    const b = computeMatchScore([
      { importance: "required", status: "matched" },
      { importance: "required", status: "missing" },
      { importance: "required", status: "not_verifiable" },
      { importance: "preferred", status: "not_verifiable" },
    ]);
    expect(a.score).toBe(50);
    expect(b.score).toBe(50);
    expect(computeMatchScore([{ importance: "required", status: "partial" }, { importance: "preferred", status: "matched" }]).score).toBeCloseTo(66.7, 1);
    expect(computeMatchScore([{ importance: "required", status: "not_verifiable" }]).verifiable).toBe(false);
  });
});

describe("deterministic grading", () => {
  const opts = ["a", "b", "c", "d"];
  it("grades single-answer MCQs all-or-nothing and ignores foreign option ids", () => {
    const q = { type: "mcq_single" as const, maxMarks: 2, optionIds: opts, correctOptionIds: ["b"] };
    expect(gradeObjective(q, { optionIds: ["b"] })).toMatchObject({ awarded: 2, isCorrect: true });
    expect(gradeObjective(q, { optionIds: ["a"] })).toMatchObject({ awarded: 0, isCorrect: false, answered: true });
    expect(gradeObjective(q, { optionIds: ["b", "a"] }).awarded).toBe(0);
    expect(gradeObjective(q, { optionIds: ["zzz"] })).toMatchObject({ awarded: 0, answered: false });
    expect(gradeObjective(q, undefined).answered).toBe(false);
  });

  it("gives partial credit on multi-answer MCQs and never below zero", () => {
    const q = { type: "mcq_multi" as const, maxMarks: 2, optionIds: opts, correctOptionIds: ["a", "c"] };
    expect(gradeObjective(q, { optionIds: ["a", "c"] })).toMatchObject({ awarded: 2, isCorrect: true });
    expect(gradeObjective(q, { optionIds: ["a"] })).toMatchObject({ awarded: 1, isCorrect: false });
    expect(gradeObjective(q, { optionIds: ["a", "b"] }).awarded).toBe(0);
    expect(gradeObjective(q, { optionIds: ["b", "d"] }).awarded).toBe(0);
    expect(gradeObjective(q, { optionIds: ["a", "b", "c", "d"] }).awarded).toBe(0); // selecting everything earns nothing
  });

  it("grades true/false and numerical answers with tolerance", () => {
    expect(gradeObjective({ type: "true_false", maxMarks: 1, correct: true }, { bool: true }).awarded).toBe(1);
    expect(gradeObjective({ type: "true_false", maxMarks: 1, correct: true }, { bool: false }).awarded).toBe(0);
    const n = { type: "numerical" as const, maxMarks: 2, value: 12.5, tolerance: 0.05 };
    expect(gradeObjective(n, { number: 12.54 }).isCorrect).toBe(true);
    expect(gradeObjective(n, { number: 12.56 }).isCorrect).toBe(false);
    expect(gradeObjective(n, { number: null }).answered).toBe(false);
    expect(numericMatches(0.1 + 0.2, 0.3, 0)).toBe(true);
    expect(numericMatches(Number.NaN, 0.3, 1)).toBe(false);
    expect(numericMatches(-5, 5, 0)).toBe(false);
  });

  it("clamps AI rubric awards to each criterion and to the question's marks", () => {
    const rubric = [{ points: 2 }, { points: 3 }];
    expect(sumRubricAwards([{ awarded: 5, max: 2 }, { awarded: 3, max: 3 }], rubric, 5)).toBe(5);
    expect(sumRubricAwards([{ awarded: -1, max: 2 }, { awarded: 1.5, max: 3 }], rubric, 5)).toBe(1.5);
    expect(sumRubricAwards([{ awarded: 2, max: 2 }], rubric, 5)).toBe(2);
    expect(sumRubricAwards([{ awarded: 99, max: 99 }, { awarded: 99, max: 99 }], rubric, 4)).toBe(4);
  });
});

describe("passing thresholds", () => {
  const item = (competency: string, awarded: number, maxMarks: number, essential = false) => ({ competency, essential, maxMarks, awarded, difficulty: 3, answered: true });

  it("passes at exactly the threshold and fails just below", () => {
    expect(computeAttemptOutcome([item("A", 7, 10)], 70, 50).passed).toBe(true);
    expect(computeAttemptOutcome([item("A", 6.9, 10)], 70, 50).passed).toBe(false);
    expect(computeAttemptOutcome([item("A", 7, 10)], 75, 50).passed).toBe(false);
  });

  it("fails a high overall score when an essential competency is below its minimum", () => {
    const o = computeAttemptOutcome([item("Core", 1, 4, true), item("Other", 16, 16)], 70, 50);
    expect(o.score).toBe(85);
    expect(o.essentialFailures).toEqual(["Core"]);
    expect(o.passed).toBe(false);
  });

  it("does not fail on an essential competency that carried too few marks to judge", () => {
    const o = computeAttemptOutcome([item("Core", 0, 1, true), item("Other", 19, 19)], 70, 50);
    expect(o.essentialFailures).toEqual([]);
    expect(o.passed).toBe(true);
  });

  it("reports per-competency percentages", () => {
    const o = computeAttemptOutcome([item("A", 1, 2), item("A", 2, 2), item("B", 0, 4)], 70, 50);
    expect(o.competencies.find((c) => c.competency === "A")).toMatchObject({ awarded: 3, possible: 4, percent: 75 });
    expect(o.competencies.find((c) => c.competency === "B")?.percent).toBe(0);
    expect(o.score).toBe(37.5);
  });
});

describe("stage unlocking", () => {
  const stages = (passed: boolean[]) => passed.map((p, i) => ({ position: i + 1, title: `Stage ${i + 1}`, passed: p }));

  it("unlocks only the stage after the last passed one", () => {
    const s = computeStageStatuses(stages([true, true, false, false, false, false]));
    expect(s.map((x) => x.status)).toEqual(["passed", "passed", "available", "locked", "locked", "locked"]);
    expect(s[3].lockedReason).toContain("Stage 3");
  });

  it("starts with only the first stage available", () => {
    expect(computeStageStatuses(stages([false, false, false])).map((x) => x.status)).toEqual(["available", "locked", "locked"]);
  });

  it("refuses to start a locked stage and allows retaking a passed one", () => {
    const st = stages([true, false, false]);
    expect(canStartStage(st, 3)).toMatchObject({ allowed: false });
    expect(canStartStage(st, 2).allowed).toBe(true);
    expect(canStartStage(st, 1).allowed).toBe(true);
    expect(canStartStage(st, 9).allowed).toBe(false);
  });

  it("does not skip a failed stage because a later one is marked passed", () => {
    const s = computeStageStatuses(stages([true, false, true, false]));
    expect(s.map((x) => x.status)).toEqual(["passed", "available", "passed", "available"]);
  });
});

describe("adaptive blueprint", () => {
  const competencies = [
    { name: "Ratios", essential: true },
    { name: "Modelling", essential: false },
    { name: "Budgeting", essential: false },
    { name: "Excel", essential: true },
  ];
  const mix = { mcq_single: 6, mcq_multi: 2, true_false: 2, numerical: 2 };
  const base = { questionCount: 12, questionMix: mix, baseDifficulty: 2, competencies, history: {} };

  it("produces exactly the configured number of slots with the configured type mix", () => {
    const { slots } = buildBlueprint(base);
    expect(slots).toHaveLength(12);
    expect(slots.filter((s) => s.type === "mcq_single")).toHaveLength(6);
    expect(slots.filter((s) => s.type === "numerical")).toHaveLength(2);
    expect(slots.every((s) => s.marks === MARKS_BY_TYPE[s.type])).toBe(true);
    expect(slots.map((s) => s.slot)).toEqual([...Array(12).keys()]);
  });

  it("covers every competency and gives weak areas more questions", () => {
    const { slots } = buildBlueprint({ ...base, history: { Ratios: { percent: 35, attempts: 1 }, Modelling: { percent: 92, attempts: 1 }, Budgeting: { percent: 90, attempts: 1 }, Excel: { percent: 88, attempts: 1 } } });
    const count = (n: string) => slots.filter((s) => s.competency === n).length;
    for (const c of competencies) expect(count(c.name)).toBeGreaterThanOrEqual(1);
    expect(count("Ratios")).toBeGreaterThan(count("Modelling"));
  });

  it("keeps competency coverage identical across attempts with the same evidence", () => {
    const a = buildBlueprint(base).slots.map((s) => `${s.competency}:${s.type}:${s.difficulty}`);
    const b = buildBlueprint(base).slots.map((s) => `${s.competency}:${s.type}:${s.difficulty}`);
    expect(a).toEqual(b);
  });

  it("raises difficulty after strong performance and never lowers it for a retake", () => {
    const weak = { Ratios: { percent: 30, attempts: 1 } };
    const strong = { Ratios: { percent: 95, attempts: 1 } };
    expect(computeDifficultyTarget({ baseDifficulty: 2, history: strong })).toBeGreaterThan(computeDifficultyTarget({ baseDifficulty: 2, history: {} }));
    expect(computeDifficultyTarget({ baseDifficulty: 2, history: weak })).toBe(2); // failing does not make it easier
    expect(computeDifficultyTarget({ baseDifficulty: 2, history: weak, previousDifficultyTarget: 2.75 })).toBe(2.75);
    expect(computeDifficultyTarget({ baseDifficulty: 5, history: strong, experienceLevel: "Experienced professional" })).toBe(5);
  });

  it("adds scenario questions when theory is strong but application is weak", () => {
    const plain = buildBlueprint(base).slots.filter((s) => s.type === "scenario").length;
    const adapted = buildBlueprint({ ...base, theoryPercent: 85, appliedPercent: 40 }).slots.filter((s) => s.type === "scenario").length;
    expect(plain).toBe(0);
    expect(adapted).toBe(2);
  });

  it("expands a mix proportionally", () => {
    expect(expandMix({ mcq_single: 1, scenario: 1 }, 5)).toHaveLength(5);
    expect(expandMix({}, 5)).toEqual([]);
    expect(expandMix({ mcq_single: 3 }, 0)).toEqual([]);
  });
});
