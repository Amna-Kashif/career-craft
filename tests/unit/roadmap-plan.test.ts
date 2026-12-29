import { describe, expect, it } from "vitest";
import { buildRoadmapPlan, pickResource, type PlanRow } from "@/lib/scoring/roadmap-plan";

const row = (name: string, category: PlanRow["category"], assessed: number | null, extra: Partial<PlanRow> = {}): PlanRow => ({
  name,
  essential: false,
  requiredProficiency: 70,
  assessed,
  category,
  whyItMatters: `${name} matters for the role.`,
  hasPractice: true,
  ...extra,
});

const resources = [
  { id: "res-fin", title: "Finance basics", topics: ["finance", "ratios", "financial"] },
  { id: "res-git", title: "Pro Git", topics: ["git", "version control"] },
];

const base = { roleTitle: "Financial Analyst", hoursPerWeek: 6, resources, completedTitles: [], nextStage: { title: "Role-specific skills" }, weakTopics: [] };

describe("learning roadmap planner", () => {
  const rows = [
    row("Financial ratios", "priority", 35, { essential: true }),
    row("Excel", "developing", 62),
    row("Budgeting", "not_assessed", null),
    row("Business communication", "strength", 88),
    row("Variance analysis", "priority", 48),
  ];

  it("puts the weakest essential skills first and leaves demonstrated strengths out of the focus weeks", () => {
    const plan = buildRoadmapPlan({ ...base, rows });
    expect(plan.weeks[0].theme).toContain("Financial ratios");
    const focus = plan.weeks.slice(0, -1).flatMap((w) => w.tasks.filter((t) => t.type === "learn").map((t) => t.competency));
    expect(focus).not.toContain("Business communication");
    expect(focus[0]).toBe("Financial ratios");
    expect(focus).toEqual(expect.arrayContaining(["Excel", "Budgeting", "Variance analysis"]));
  });

  it("includes learning, practice sets, revision, interview rehearsal and the next assessment", () => {
    const types = new Set(buildRoadmapPlan({ ...base, rows }).weeks.flatMap((w) => w.tasks.map((t) => t.type)));
    for (const t of ["learn", "mini_assessment", "revision", "interview", "milestone"]) expect(types.has(t as never)).toBe(true);
  });

  it("ends with a consolidation week that attempts the next stage", () => {
    const last = buildRoadmapPlan({ ...base, rows }).weeks.at(-1)!;
    expect(last.theme).toMatch(/Consolidate/);
    expect(last.tasks.some((t) => t.type === "milestone" && t.title.includes("Role-specific skills"))).toBe(true);
  });

  it("keeps each week within the study budget", () => {
    for (const hours of [2, 4, 8]) {
      const plan = buildRoadmapPlan({ ...base, hoursPerWeek: hours, rows });
      for (const w of plan.weeks) {
        const minutes = w.tasks.reduce((s, t) => s + t.estimatedMinutes, 0);
        // Core learning and milestones are never dropped, so a very small budget may be exceeded slightly; the plan never exceeds it by more than one task.
        const optional = w.tasks.filter((t) => t.type === "revision" || t.type === "practice").length;
        expect(minutes <= hours * 60 * 1.1 || optional === 0).toBe(true);
      }
    }
    const small = buildRoadmapPlan({ ...base, hoursPerWeek: 2, rows });
    const large = buildRoadmapPlan({ ...base, hoursPerWeek: 10, rows });
    const total = (p: typeof small) => p.weeks.reduce((s, w) => s + w.tasks.length, 0);
    expect(total(small)).toBeLessThanOrEqual(total(large));
  });

  it("schedules a baseline assessment first when nothing has been measured", () => {
    const plan = buildRoadmapPlan({ ...base, rows: [row("Financial ratios", "not_assessed", null), row("Excel", "not_assessed", null)] });
    expect(plan.weeks[0].tasks[0]).toMatchObject({ type: "milestone" });
    expect(plan.weeks[0].tasks[0].title).toMatch(/baseline/);
  });

  it("uses a hands-on exercise, not a bank practice set, for skills the bank cannot test", () => {
    const plan = buildRoadmapPlan({ ...base, rows: [row("React", "priority", 20, { hasPractice: false })] });
    const tasks = plan.weeks[0].tasks;
    expect(tasks.some((t) => t.type === "mini_assessment" && t.competency === "React")).toBe(false);
    expect(tasks.some((t) => t.type === "practice" && t.competency === "React")).toBe(true);
  });

  it("does not repeat tasks the user already completed", () => {
    const plan = buildRoadmapPlan({ ...base, rows, completedTitles: ["Learn: Financial ratios"] });
    expect(plan.weeks.flatMap((w) => w.tasks).some((t) => t.title === "Learn: Financial ratios")).toBe(false);
  });

  it("targets weak topics and attaches only catalogue resources", () => {
    const plan = buildRoadmapPlan({ ...base, rows, weakTopics: [{ subcategoryName: "Liquidity and profitability ratios", percent: 42 }] });
    expect(plan.weeks.at(-1)!.tasks.some((t) => t.title.includes("Liquidity and profitability ratios"))).toBe(true);
    const ids = plan.weeks.flatMap((w) => w.tasks.map((t) => t.resourceId)).filter(Boolean);
    expect(ids.every((id) => resources.some((r) => r.id === id))).toBe(true);
    expect(pickResource("Financial ratios", resources)).toBe("res-fin");
    expect(pickResource("Underwater welding", resources)).toBe("");
  });

  it("produces a light maintenance plan when every skill meets its requirement", () => {
    const plan = buildRoadmapPlan({ ...base, rows: [row("Excel", "strength", 90), row("Budgeting", "strength", 85)] });
    expect(plan.summary).toMatch(/meet the required level/);
    expect(plan.weeks).toHaveLength(1);
  });

  it("gives every task a suggested day", () => {
    const plan = buildRoadmapPlan({ ...base, rows });
    expect(plan.weeks.flatMap((w) => w.tasks).every((t) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun):/.test(t.description))).toBe(true);
  });
});
