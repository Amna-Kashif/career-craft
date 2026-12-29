/**
 * Deterministic learning-roadmap planner. Pure: it turns measured results into a week-by-week plan
 * with no AI call, so a roadmap is instant, free, reproducible, and always reflects the data.
 */

export type PlanRow = {
  name: string;
  essential: boolean;
  requiredProficiency: number;
  /** Measured percent, or null when not assessed yet. */
  assessed: number | null;
  category: "strength" | "developing" | "priority" | "not_assessed";
  whyItMatters: string;
  /** True when the question bank can serve practice sets for this competency. */
  hasPractice: boolean;
};

export type PlanResource = { id: string; title: string; topics: string[] };

export type PlanInput = {
  roleTitle: string;
  hoursPerWeek: number;
  rows: PlanRow[];
  resources: PlanResource[];
  completedTitles: string[];
  nextStage: { title: string } | null;
  weakTopics: { subcategoryName: string; percent: number }[];
};

export type PlanTask = {
  title: string;
  description: string;
  type: "learn" | "practice" | "mini_assessment" | "revision" | "interview" | "milestone";
  competency: string;
  estimatedMinutes: number;
  resourceId: string;
};
export type PlanWeek = { week: number; theme: string; milestone: string; tasks: PlanTask[] };
export type Plan = { summary: string; weeks: PlanWeek[] };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const RANK = { priority: 0, developing: 1, not_assessed: 2, strength: 3 } as const;
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);

export function pickResource(name: string, resources: PlanResource[]): string {
  const ws = words(name);
  let best: { id: string; hits: number } | null = null;
  for (const r of resources) {
    const hits = r.topics.filter((t) => ws.some((w) => t.includes(w) || w.includes(t))).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { id: r.id, hits };
  }
  return best?.id ?? "";
}

const level = (r: PlanRow) => (r.assessed === null ? "You have not been assessed on this yet." : `Your measured level is ${Math.round(r.assessed)}% against a required ${r.requiredProficiency}%.`);

export function buildRoadmapPlan(input: PlanInput): Plan {
  const budget = Math.max(30, Math.round(input.hoursPerWeek * 60));
  const done = new Set(input.completedTitles.map((t) => t.toLowerCase()));
  const need = input.rows
    .filter((r) => r.category !== "strength")
    .sort((a, b) => Number(b.essential) - Number(a.essential) || RANK[a.category] - RANK[b.category] || (b.requiredProficiency - (b.assessed ?? 0)) - (a.requiredProficiency - (a.assessed ?? 0)));
  const noEvidence = input.rows.length > 0 && input.rows.every((r) => r.assessed === null);

  // Two competencies per week keeps each week focused; a final week consolidates.
  const focusWeeks = Math.min(5, Math.max(1, Math.ceil(need.length / 2)));
  const weeks: PlanWeek[] = [];
  let prev: PlanRow[] = [];

  for (let w = 1; w <= focusWeeks; w++) {
    const focus = need.slice((w - 1) * 2, w * 2);
    if (focus.length === 0) break;
    const tasks: PlanTask[] = [];
    if (w === 1 && noEvidence && input.nextStage) {
      tasks.push({ title: `Take ${input.nextStage.title} to set your baseline`, description: "Your first assessment shows which skills need the most work, so the rest of this plan can be adjusted to your real results.", type: "milestone", competency: "", estimatedMinutes: 30, resourceId: "" });
    }
    for (const r of focus) {
      tasks.push({ title: `Learn: ${r.name}`, description: `${r.whyItMatters} ${level(r)}`.trim(), type: "learn", competency: r.name, estimatedMinutes: 40, resourceId: pickResource(r.name, input.resources) });
      tasks.push(
        r.hasPractice
          ? { title: `Practice set: ${r.name}`, description: "Ten questions from the question bank. Read every explanation, especially for answers you missed.", type: "mini_assessment", competency: r.name, estimatedMinutes: 25, resourceId: "" }
          : { title: `Hands-on exercise: ${r.name}`, description: "Complete one practical exercise that uses this skill, then write down what was hard and what you would do differently.", type: "practice", competency: r.name, estimatedMinutes: 45, resourceId: "" },
      );
    }
    for (const r of prev) {
      tasks.push({ title: `Revise: ${r.name}`, description: "Re-read your notes and the explanations from last week's practice, then redo the questions you missed.", type: "revision", competency: r.name, estimatedMinutes: 20, resourceId: "" });
    }
    weeks.push({
      week: w,
      theme: focus.map((r) => r.name).join(" and "),
      milestone: focus.map((r) => `${r.name}: ${r.requiredProficiency}% or better in practice`).join("; "),
      tasks,
    });
    prev = focus;
  }

  // Consolidation week: revisit the earlier topics, practise mixed questions and rehearse interviews.
  const finalTasks: PlanTask[] = [];
  for (const r of prev) finalTasks.push({ title: `Revise: ${r.name}`, description: "Last review before your next assessment.", type: "revision", competency: r.name, estimatedMinutes: 20, resourceId: "" });
  for (const t of input.weakTopics.slice(0, 2)) finalTasks.push({ title: `Targeted practice: ${t.subcategoryName}`, description: `Your accuracy on this topic is ${Math.round(t.percent)}%. Use Practice Center → Weak areas to drill it.`, type: "mini_assessment", competency: "", estimatedMinutes: 25, resourceId: "" });
  finalTasks.push({ title: "Mixed practice for your role", description: "A mixed set across your role's subjects, to check the earlier weeks have stuck.", type: "mini_assessment", competency: "", estimatedMinutes: 30, resourceId: "" });
  finalTasks.push({ title: "Rehearse role-specific interview answers", description: "Use the Interview Studio to practise at least four questions and review the feedback.", type: "interview", competency: "", estimatedMinutes: 40, resourceId: "" });
  if (input.nextStage) finalTasks.push({ title: `Attempt ${input.nextStage.title}`, description: "Take your next assessment stage with a fresh set of questions.", type: "milestone", competency: "", estimatedMinutes: 30, resourceId: "" });
  weeks.push({ week: weeks.length + 1, theme: "Consolidate and assess", milestone: input.nextStage ? `Attempt ${input.nextStage.title}` : "Review your readiness report", tasks: finalTasks });

  // Fit each week to the study budget: drop optional items from the end, never milestones or first-week learning.
  for (const wk of weeks) {
    let total = wk.tasks.reduce((s, t) => s + t.estimatedMinutes, 0);
    for (let i = wk.tasks.length - 1; i > 0 && total > budget * 1.1; i--) {
      if (wk.tasks[i].type === "revision" || wk.tasks[i].type === "practice") {
        total -= wk.tasks[i].estimatedMinutes;
        wk.tasks.splice(i, 1);
      }
    }
  }

  // Spread tasks across the week and drop work the user already finished.
  const out = weeks.map((wk) => {
    const tasks = wk.tasks.filter((t) => !done.has(t.title.toLowerCase()));
    return { ...wk, tasks: tasks.map((t, i) => ({ ...t, description: `${DAYS[Math.min(6, Math.floor((i * 5) / Math.max(1, tasks.length)))]}: ${t.description}`.trim() })) };
  });

  const weakNames = need.slice(0, 3).map((r) => r.name);
  const summary = need.length
    ? `This plan focuses on ${weakNames.join(", ")}${need.length > 3 ? ` and ${need.length - 3} more skill${need.length - 3 === 1 ? "" : "s"}` : ""} for ${input.roleTitle}, using about ${input.hoursPerWeek} study hour${input.hoursPerWeek === 1 ? "" : "s"} a week. It is built from your measured results and will be refreshed as new results arrive.`
    : `Your measured results meet the required level for ${input.roleTitle}. This plan keeps your skills fresh and prepares your next assessment.`;
  return { summary, weeks: out.filter((w) => w.tasks.length > 0) };
}
