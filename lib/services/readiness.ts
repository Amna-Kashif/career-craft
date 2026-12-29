import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { assessmentPathways, assessments, assessmentStages, competencyScores, learningRoadmaps, readinessReports, roadmapTasks, targetRoles } from "@/lib/db/schema";
import { writeReadinessNarrative } from "@/lib/ai/career";
import { UserFacingError } from "@/lib/cv/extract";
import { computeReadiness, STAGE_TO_COMPONENT, type ComponentInput, type Weights } from "@/lib/scoring/readiness";
import { getSetting } from "@/lib/settings";
import { matchTopics } from "@/lib/question-bank/relevance";
import { loadTaxonomy } from "./question-bank";
import { getRequirementsForTarget } from "./targets";

export async function computeReadinessFor(userId: string, targetId: string) {
  const [target] = await db.select().from(targetRoles).where(and(eq(targetRoles.id, targetId), eq(targetRoles.userId, userId)));
  if (!target) return null;
  const weights = (await getSetting("scoringWeights")) as Weights;
  const stages = await db
    .select({ a: assessments, stage: assessmentStages })
    .from(assessments)
    .innerJoin(assessmentPathways, eq(assessmentPathways.id, assessments.pathwayId))
    .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(and(eq(assessmentPathways.userId, userId), eq(assessmentPathways.targetId, targetId)))
    .orderBy(asc(assessments.position));

  const scores: ComponentInput = {};
  for (const s of stages) {
    const key = STAGE_TO_COMPONENT[s.a.stageKey];
    if (!key) continue;
    if (s.a.stageKey === "profile_review") {
      // CV relevance exists only once the profile is confirmed and the match has been computed.
      scores.cvRelevance = s.a.passedAt && target.match ? target.match.score : null;
    } else {
      // Only completed, graded attempts count. No attempt = pending, never zero.
      scores[key] = s.a.attemptsCount > 0 && s.a.bestScore !== null ? s.a.bestScore : null;
    }
  }
  const allComplete = stages.length > 0 && stages.every((s) => (s.a.stageKey === "profile_review" ? s.a.passedAt !== null : s.a.attemptsCount > 0));
  const result = computeReadiness(weights, scores, allComplete);
  return {
    target,
    weights,
    result,
    stages: stages.map((s) => ({
      key: s.a.stageKey,
      position: s.a.position,
      title: s.stage.title,
      status: s.a.status,
      passed: s.a.passedAt !== null,
      bestScore: s.a.bestScore,
      attemptsCount: s.a.attemptsCount,
      passingScore: s.stage.passingScore,
    })),
  };
}

/** Stores a numbers-only snapshot after each graded attempt so readiness can be charted over time. */
export async function snapshotReadiness(userId: string, targetId: string) {
  const data = await computeReadinessFor(userId, targetId);
  if (!data) return;
  await db.insert(readinessReports).values({
    userId,
    targetId,
    overallScore: data.result.overallScore,
    provisionalScore: data.result.provisionalScore,
    classification: data.result.classification,
    components: data.result.components,
    narrative: null,
  });
}

export type MatrixCategory = "strength" | "developing" | "priority" | "not_assessed";

export async function getSkillMatrix(userId: string, targetId: string) {
  const [target] = await db.select().from(targetRoles).where(and(eq(targetRoles.id, targetId), eq(targetRoles.userId, userId)));
  if (!target) return null;
  const requirements = (await getRequirementsForTarget(target)).filter((r) => r.kind === "skill" || r.kind === "tool");
  const scores = await db
    .select()
    .from(competencyScores)
    .where(and(eq(competencyScores.userId, userId), eq(competencyScores.targetId, targetId)))
    .orderBy(desc(competencyScores.createdAt));
  const [roadmap] = await db.select({ id: learningRoadmaps.id }).from(learningRoadmaps).where(and(eq(learningRoadmaps.userId, userId), eq(learningRoadmaps.targetId, targetId), eq(learningRoadmaps.status, "active")));
  const tasks = roadmap ? await db.select().from(roadmapTasks).where(and(eq(roadmapTasks.roadmapId, roadmap.id), eq(roadmapTasks.status, "todo"))).orderBy(asc(roadmapTasks.week), asc(roadmapTasks.position)) : [];

  const taxonomy = await loadTaxonomy();
  const rows = requirements.map((r) => {
    const evidence = scores.filter((s) => s.competency === r.name).slice(0, 3);
    const possible = evidence.reduce((s, e) => s + e.possible, 0);
    const awarded = evidence.reduce((s, e) => s + e.awarded, 0);
    const assessed = possible > 0 ? Math.round((awarded / possible) * 1000) / 10 : null;
    const cv = target.match?.items.find((i) => i.requirementId === r.id) ?? null;
    const gap = assessed === null ? null : Math.max(0, r.requiredProficiency - assessed);
    const category: MatrixCategory = assessed === null ? "not_assessed" : assessed >= r.requiredProficiency ? "strength" : assessed >= Math.max(50, r.requiredProficiency - 20) ? "developing" : "priority";
    const task = tasks.find((t) => t.competency === r.name);
    const topic = matchTopics(r.name, taxonomy)[0];
    const cat = topic ? taxonomy.categories.find((c) => c.slug === topic.categorySlug) : undefined;
    const sub = topic && topic.subcategorySlugs.length === 1 ? cat?.subcategories.find((s) => s.slug === topic.subcategorySlugs[0]) : undefined;
    const practiceTopic = cat ? { categorySlug: cat.slug, categoryName: cat.name, subcategorySlug: sub?.slug ?? null, subcategoryName: sub?.name ?? null } : null;
    // Transparent rule of thumb: roughly 1.5 focused hours per 5 points of gap, minimum 2 hours.
    const effortHours = gap === null ? null : gap === 0 ? 0 : Math.max(2, Math.round((gap / 5) * 1.5));
    return {
      requirementId: r.id,
      name: r.name,
      kind: r.kind,
      essential: r.essential,
      importance: r.importance,
      requiredProficiency: r.requiredProficiency,
      cvStatus: cv?.status ?? null,
      cvEvidence: cv?.evidence ?? null,
      assessed,
      gap,
      category,
      whyItMatters: r.whyItMatters || `${r.name} is ${r.essential ? "an essential" : r.importance === "preferred" ? "a preferred" : "a required"} ${r.kind} for ${target.title}; employers typically probe it directly in screening and interviews.`,
      evidence: evidence.map((e) => ({ stageKey: e.stageKey, percent: e.percent, awarded: e.awarded, possible: e.possible, avgDifficulty: e.avgDifficulty, at: e.createdAt, attemptId: e.attemptId })),
      practiceTopic,
      suggestedActivity: task ? task.title : category === "strength" ? `Keep ${r.name} fresh with an occasional practice set.` : `Work through a focused practice set on ${r.name}, then review the explanations for every question you missed.`,
      effortHours,
    };
  });
  const order: Record<MatrixCategory, number> = { priority: 0, developing: 1, not_assessed: 2, strength: 3 };
  rows.sort((a, b) => order[a.category] - order[b.category] || Number(b.essential) - Number(a.essential) || (b.gap ?? 0) - (a.gap ?? 0));
  return { target, rows, hasMatch: Boolean(target.match), hasEvidence: scores.length > 0 };
}

export async function generateReadinessReport(userId: string, targetId: string) {
  const data = await computeReadinessFor(userId, targetId);
  if (!data) throw new UserFacingError("Choose a target role first.");
  const matrix = await getSkillMatrix(userId, targetId);
  if (data.result.completedWeight === 0) throw new UserFacingError("Complete at least one stage before generating a report.");
  const facts = {
    targetRole: data.target.title,
    overallScore: data.result.overallScore,
    provisionalScore: data.result.provisionalScore,
    classification: data.result.classification,
    isFinal: data.result.overallScore !== null,
    components: data.result.components.map((c) => ({ label: c.label, weight: c.weight, score: c.score, status: c.status })),
    stages: data.stages.map((s) => ({ title: s.title, passed: s.passed, bestScore: s.bestScore, attempts: s.attemptsCount, passingScore: s.passingScore })),
    competencies: (matrix?.rows ?? []).map((r) => ({ name: r.name, essential: r.essential, required: r.requiredProficiency, assessed: r.assessed, category: r.category })),
  };
  const narrative = await writeReadinessNarrative(facts, userId);
  const [row] = await db
    .insert(readinessReports)
    .values({ userId, targetId, overallScore: data.result.overallScore, provisionalScore: data.result.provisionalScore, classification: data.result.classification, components: data.result.components, narrative })
    .returning();
  return row;
}

export async function getLatestNarrativeReport(userId: string, targetId: string) {
  const rows = await db
    .select()
    .from(readinessReports)
    .where(and(eq(readinessReports.userId, userId), eq(readinessReports.targetId, targetId)))
    .orderBy(desc(readinessReports.createdAt))
    .limit(40);
  return rows.find((r) => r.narrative !== null) ?? null;
}

export async function getReadinessHistory(userId: string, targetIds: string[], since?: Date) {
  if (targetIds.length === 0) return [];
  const rows = await db
    .select({ id: readinessReports.id, targetId: readinessReports.targetId, overallScore: readinessReports.overallScore, provisionalScore: readinessReports.provisionalScore, createdAt: readinessReports.createdAt })
    .from(readinessReports)
    .where(and(eq(readinessReports.userId, userId), inArray(readinessReports.targetId, targetIds)))
    .orderBy(asc(readinessReports.createdAt));
  return since ? rows.filter((r) => r.createdAt >= since) : rows;
}
