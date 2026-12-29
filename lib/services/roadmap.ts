import "server-only";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { careerProfiles, learningResources, learningRoadmaps, roadmapTasks } from "@/lib/db/schema";
import { UserFacingError } from "@/lib/cv/extract";
import { enqueueJob } from "@/lib/jobs";
import { buildRoadmapPlan } from "@/lib/scoring/roadmap-plan";
import { evaluateAchievements, notify } from "./platform";
import { getTopicPerformance } from "./question-bank";
import { getPathwayView } from "./assessments";
import { getSkillMatrix } from "./readiness";
import { getOwnedTarget } from "./targets";

type Progress = (stage: string, pct: number) => Promise<void>;

export async function requestRoadmap(userId: string, targetId: string, hoursPerWeek: number) {
  const hours = Math.round(hoursPerWeek);
  if (!Number.isFinite(hours) || hours < 1 || hours > 40) throw new UserFacingError("Choose between 1 and 40 study hours per week.");
  const target = await getOwnedTarget(userId, targetId);
  if (!target) throw new UserFacingError("Choose a target role first.");
  await db.update(careerProfiles).set({ studyHoursPerWeek: hours }).where(eq(careerProfiles.userId, userId));
  return enqueueJob({ userId, type: "roadmap.generate", payload: { targetId, hoursPerWeek: String(hours) }, dedupeKey: `roadmap.generate:${targetId}` });
}

export async function runRoadmapGeneration(userId: string, targetId: string, hoursPerWeek: number, progress: Progress) {
  const target = await getOwnedTarget(userId, targetId);
  if (!target) throw new UserFacingError("Choose a target role first.");
  await progress("Collecting your assessment evidence", 15);
  const matrix = await getSkillMatrix(userId, targetId);
  if (!matrix || matrix.rows.length === 0) throw new UserFacingError("This role has no requirements to plan around yet.");
  const pathway = await getPathwayView(userId, targetId);
  const nextStage = pathway.find((s) => s.status === "available" && s.key !== "profile_review") ?? pathway.find((s) => s.status === "available");
  const [previous] = await db.select().from(learningRoadmaps).where(and(eq(learningRoadmaps.userId, userId), eq(learningRoadmaps.targetId, targetId), eq(learningRoadmaps.status, "active")));
  const completed = previous ? await db.select({ title: roadmapTasks.title }).from(roadmapTasks).where(and(eq(roadmapTasks.roadmapId, previous.id), eq(roadmapTasks.status, "done"))) : [];
  const resources = await db.select({ id: learningResources.id, title: learningResources.title, topics: learningResources.topics }).from(learningResources).where(eq(learningResources.verified, true));

  await progress("Planning your weeks from your results", 45);
  const topics = await getTopicPerformance(userId);
  const plan = buildRoadmapPlan({
    roleTitle: target.title,
    hoursPerWeek,
    rows: matrix.rows.map((m) => ({ name: m.name, essential: m.essential, requiredProficiency: m.requiredProficiency, assessed: m.assessed, category: m.category, whyItMatters: m.whyItMatters, hasPractice: m.practiceTopic !== null })),
    resources,
    completedTitles: completed.map((c) => c.title),
    nextStage: nextStage ? { title: nextStage.title } : null,
    weakTopics: topics.filter((t) => t.questions >= 3 && t.percent < 70).slice(0, 4).map((t) => ({ subcategoryName: t.subcategoryName, percent: t.percent })),
  });
  if (plan.weeks.length === 0) throw new UserFacingError("The AI did not return a usable plan. Please try again.");

  await progress("Saving your roadmap", 90);
  await db.transaction(async (tx) => {
    // Earlier roadmaps are archived, not deleted, so completed work stays in the analytics history.
    await tx.update(learningRoadmaps).set({ status: "archived" }).where(and(eq(learningRoadmaps.userId, userId), eq(learningRoadmaps.targetId, targetId), eq(learningRoadmaps.status, "active")));
    const [roadmap] = await tx
      .insert(learningRoadmaps)
      .values({ userId, targetId, hoursPerWeek, summary: plan.summary, weekThemes: plan.weeks.map((w) => ({ week: w.week, theme: w.theme, milestone: w.milestone })) })
      .returning({ id: learningRoadmaps.id });
    await tx.insert(roadmapTasks).values(
      plan.weeks.flatMap((w) =>
        w.tasks.map((t, i) => ({
          roadmapId: roadmap.id,
          userId,
          week: w.week,
          position: i,
          title: t.title,
          description: t.description,
          type: t.type,
          competency: t.competency,
          estimatedMinutes: t.estimatedMinutes,
          resourceId: t.resourceId || null,
        })),
      ),
    );
  });
  await notify(userId, { type: "roadmap_update", title: previous ? "Your learning roadmap was updated" : "Your learning roadmap is ready", body: `${plan.weeks.length} weeks planned around ${hoursPerWeek} study hours per week for ${target.title}.`, href: "/dashboard/roadmap" });
}

export async function getActiveRoadmap(userId: string, targetId: string) {
  const roadmap = await db.query.learningRoadmaps.findFirst({
    where: and(eq(learningRoadmaps.userId, userId), eq(learningRoadmaps.targetId, targetId), eq(learningRoadmaps.status, "active")),
    with: { tasks: { orderBy: [asc(roadmapTasks.week), asc(roadmapTasks.position)], with: { resource: true } } },
  });
  return roadmap ?? null;
}

export async function setTaskStatus(userId: string, taskId: string, status: "todo" | "done") {
  const updated = await db
    .update(roadmapTasks)
    .set({ status, completedAt: status === "done" ? new Date() : null })
    .where(and(eq(roadmapTasks.id, taskId), eq(roadmapTasks.userId, userId)))
    .returning({ id: roadmapTasks.id });
  if (!updated.length) throw new UserFacingError("That task could not be found.");
  if (status === "done") await evaluateAchievements(userId);
}

/** Minutes of learning tasks completed per ISO week, for the weekly progress chart. */
export async function getWeeklyLearning(userId: string, weeks = 8) {
  const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ week: sql<string>`to_char(date_trunc('week', ${roadmapTasks.completedAt}), 'YYYY-MM-DD')`, minutes: sql<number>`sum(${roadmapTasks.estimatedMinutes})::int`, tasks: sql<number>`count(*)::int` })
    .from(roadmapTasks)
    .where(and(eq(roadmapTasks.userId, userId), eq(roadmapTasks.status, "done"), gte(roadmapTasks.completedAt, since)))
    .groupBy(sql`date_trunc('week', ${roadmapTasks.completedAt})`)
    .orderBy(sql`date_trunc('week', ${roadmapTasks.completedAt})`);
  return rows;
}

export async function getRoadmapProgress(userId: string) {
  const rows = await db
    .select({ status: roadmapTasks.status, n: sql<number>`count(*)::int`, minutes: sql<number>`coalesce(sum(${roadmapTasks.estimatedMinutes}), 0)::int` })
    .from(roadmapTasks)
    .innerJoin(learningRoadmaps, eq(learningRoadmaps.id, roadmapTasks.roadmapId))
    .where(and(eq(roadmapTasks.userId, userId), eq(learningRoadmaps.status, "active")))
    .groupBy(roadmapTasks.status);
  const by = Object.fromEntries(rows.map((r) => [r.status, r]));
  const done = by.done?.n ?? 0;
  const todo = by.todo?.n ?? 0;
  return { done, todo, skipped: by.skipped?.n ?? 0, total: done + todo, percent: done + todo > 0 ? Math.round((done / (done + todo)) * 100) : 0, minutesDone: by.done?.minutes ?? 0 };
}

export async function latestRoadmapFor(userId: string) {
  const [r] = await db.select().from(learningRoadmaps).where(and(eq(learningRoadmaps.userId, userId), eq(learningRoadmaps.status, "active"))).orderBy(desc(learningRoadmaps.createdAt)).limit(1);
  return r ?? null;
}
