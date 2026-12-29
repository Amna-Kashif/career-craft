import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  achievements,
  announcements,
  assessmentAttempts,
  assessmentResults,
  careerProfiles,
  competencyScores,
  cvAnalyses,
  cvs,
  cvVersions,
  interviewSessions,
  notifications,
  userAchievements,
} from "@/lib/db/schema";
import { getPathwayView, listAttempts } from "./assessments";
import { getTopicPerformance } from "./question-bank";
import { computeReadinessFor, getReadinessHistory, getSkillMatrix } from "./readiness";
import { getRoadmapProgress, getWeeklyLearning } from "./roadmap";
import { getActiveTarget, listTargets } from "./targets";

export async function getCareerProfile(userId: string) {
  const [p] = await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
  if (p) return p;
  const [created] = await db.insert(careerProfiles).values({ userId }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)))[0];
}

export async function getUnreadCount(userId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return n;
}

export type NextAction = { title: string; body: string; href: string; cta: string };

export async function getOverview(userId: string) {
  const profile = await getCareerProfile(userId);
  const target = await getActiveTarget(userId);
  const [activeCv] = await db.select().from(cvs).where(and(eq(cvs.userId, userId), eq(cvs.isActive, true)));
  const [cvCount] = await db.select({ n: sql<number>`count(*)::int` }).from(cvs).where(eq(cvs.userId, userId));
  const [pendingReview] = await db.select({ id: cvVersions.id, cvId: cvVersions.cvId }).from(cvVersions).where(and(eq(cvVersions.userId, userId), eq(cvVersions.status, "review"))).limit(1);
  const [analysis] = activeCv
    ? await db
        .select({ a: cvAnalyses })
        .from(cvAnalyses)
        .innerJoin(cvVersions, eq(cvVersions.id, cvAnalyses.cvVersionId))
        .where(and(eq(cvVersions.cvId, activeCv.id), eq(cvAnalyses.userId, userId)))
        .orderBy(desc(cvAnalyses.createdAt))
        .limit(1)
    : [];

  const pathway = target ? await getPathwayView(userId, target.id) : [];
  const readiness = target ? await computeReadinessFor(userId, target.id) : null;
  const matrix = target ? await getSkillMatrix(userId, target.id) : null;
  const assessed = (matrix?.rows ?? []).filter((r) => r.assessed !== null);
  // Disjoint lists: with few assessed competencies the same item must not appear as both a strength and a weakness.
  const ranked = [...assessed].sort((a, b) => (b.assessed ?? 0) - (a.assessed ?? 0));
  const strongest = ranked.slice(0, Math.min(3, Math.ceil(ranked.length / 2)));
  const weakest = ranked.slice(strongest.length).reverse().slice(0, 3);

  const [completed] = await db.select({ n: sql<number>`count(*)::int` }).from(assessmentResults).where(eq(assessmentResults.userId, userId));
  const trend = target
    ? await db
        .select({ score: assessmentResults.score, stageKey: assessmentResults.stageKey, createdAt: assessmentResults.createdAt, passed: assessmentResults.passed })
        .from(assessmentResults)
        .where(and(eq(assessmentResults.userId, userId), eq(assessmentResults.targetId, target.id)))
        .orderBy(asc(assessmentResults.createdAt))
        .limit(40)
    : [];
  const weekly = await getWeeklyLearning(userId, 8);
  const roadmap = await getRoadmapProgress(userId);
  const activity = await db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(6);
  const activeAnnouncements = await db.select().from(announcements).where(eq(announcements.isActive, true)).orderBy(desc(announcements.createdAt)).limit(2);

  const topicRows = await getTopicPerformance(userId);
  const topics = {
    weak: topicRows.filter((t) => t.questions >= 3 && t.percent < 70).slice(0, 5),
    strong: [...topicRows].filter((t) => t.questions >= 3 && t.percent >= 80).sort((a, b) => b.percent - a.percent).slice(0, 5),
    tracked: topicRows.length,
  };
  const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [practice30] = await db.select({ sets: sql<number>`count(*)::int` }).from(assessmentResults).where(and(eq(assessmentResults.userId, userId), eq(assessmentResults.stageKey, "practice"), gte(assessmentResults.createdAt, since30)));
  const practice = {
    sets30d: practice30.sets,
    questionsTotal: topicRows.reduce((s, t) => s + t.practiceQuestions, 0),
    recent: await listAttempts(userId, { kind: "practice", limit: 5 }),
  };
  const history = await listAttempts(userId, { limit: 8 });

  const current = pathway.find((s) => s.status === "available") ?? null;
  let next: NextAction;
  if (cvCount.n === 0) next = { title: "Upload your CV", body: "Everything starts from your CV: your profile, role match and personalised assessments.", href: "/dashboard/cvs", cta: "Upload CV" };
  else if (pendingReview) next = { title: "Review your extracted profile", body: "Check what was extracted from your CV and correct anything before it is used.", href: `/dashboard/cvs/${pendingReview.cvId}/review/${pendingReview.id}`, cta: "Review profile" };
  else if (!profile.confirmedProfile) next = { title: "Confirm your CV profile", body: "Your CV has not been confirmed yet. Open it to review the extracted details.", href: "/dashboard/cvs", cta: "Open My CVs" };
  else if (!target) next = { title: "Choose a target role", body: "Pick a role from the library or paste a job description to compare your CV against it.", href: "/dashboard/targets", cta: "Choose role" };
  else if (!target.match) next = { title: "Compare your CV with the role", body: `Run the match between your confirmed profile and ${target.title}.`, href: "/dashboard/targets", cta: "Open Target Roles" };
  else if (current?.openAttempt) next = { title: `Continue ${current.title}`, body: "You have an assessment in progress.", href: `/assessments/${current.openAttempt.id}`, cta: "Continue" };
  else if (current) next = { title: `Start stage ${current.position}: ${current.title}`, body: current.attemptsCount > 0 ? `Your last score was ${current.lastScore}%. A retake uses entirely new questions.` : current.description, href: "/dashboard/assessments", cta: current.attemptsCount > 0 ? "Retake" : "Start stage" };
  else next = { title: "View your readiness report", body: "You have completed every stage. Review your final readiness report.", href: "/dashboard/readiness", cta: "Open report" };

  return { topics, practice, history, profile, target, activeCv: activeCv ?? null, analysis: analysis?.a ?? null, pathway, current, readiness, strongest, weakest, completedAssessments: completed.n, trend, weekly, roadmap, activity, announcements: activeAnnouncements, next, hasCv: cvCount.n > 0 };
}

export type AnalyticsFilters = { from?: Date; to?: Date; targetId?: string; kind?: "stage" | "practice"; category?: string };

export async function getAnalytics(userId: string, f: AnalyticsFilters) {
  const targets = await listTargets(userId);
  const targetIds = f.targetId ? targets.filter((t) => t.id === f.targetId).map((t) => t.id) : targets.map((t) => t.id);
  const where = [eq(assessmentResults.userId, userId)];
  if (targetIds.length) where.push(inArray(assessmentResults.targetId, targetIds));
  if (f.from) where.push(gte(assessmentResults.createdAt, f.from));
  if (f.to) where.push(lte(assessmentResults.createdAt, f.to));
  if (f.kind === "practice") where.push(eq(assessmentResults.stageKey, "practice"));
  if (f.kind === "stage") where.push(sql`${assessmentResults.stageKey} <> 'practice'`);

  const results = targetIds.length
    ? await db
        .select({ id: assessmentResults.id, attemptId: assessmentResults.attemptId, targetId: assessmentResults.targetId, stageKey: assessmentResults.stageKey, score: assessmentResults.score, passed: assessmentResults.passed, durationSeconds: assessmentResults.durationSeconds, summary: assessmentResults.summary, createdAt: assessmentResults.createdAt, attemptNo: assessmentAttempts.attemptNo, difficultyTarget: assessmentAttempts.difficultyTarget, practiceCompetency: assessmentAttempts.practiceCompetency })
        .from(assessmentResults)
        .innerJoin(assessmentAttempts, eq(assessmentAttempts.id, assessmentResults.attemptId))
        .where(and(...where))
        .orderBy(asc(assessmentResults.createdAt))
    : [];

  const attemptIds = results.map((r) => r.attemptId);
  const comps = attemptIds.length ? await db.select().from(competencyScores).where(inArray(competencyScores.attemptId, attemptIds)).orderBy(asc(competencyScores.createdAt)) : [];
  const byComp = new Map<string, { awarded: number; possible: number; first: number; last: number; n: number }>();
  for (const c of comps) {
    const e = byComp.get(c.competency) ?? { awarded: 0, possible: 0, first: c.percent, last: c.percent, n: 0 };
    e.awarded += c.awarded;
    e.possible += c.possible;
    e.last = c.percent;
    e.n += 1;
    byComp.set(c.competency, e);
  }
  let competencies = [...byComp.entries()].map(([name, e]) => ({ name, percent: e.possible > 0 ? Math.round((e.awarded / e.possible) * 1000) / 10 : 0, first: e.first, last: e.last, change: Math.round((e.last - e.first) * 10) / 10, attempts: e.n }));
  if (f.category) {
    const matrices = await Promise.all(targetIds.map((id) => getSkillMatrix(userId, id)));
    const allowed = new Set(matrices.flatMap((m) => (m?.rows ?? []).filter((r) => r.kind === f.category).map((r) => r.name)));
    competencies = competencies.filter((c) => allowed.has(c.name));
  }
  competencies.sort((a, b) => b.percent - a.percent);

  // Improvement between consecutive attempts at the same stage.
  const improvements: { stageKey: string; from: number; to: number; delta: number; at: Date }[] = [];
  const lastByStage = new Map<string, number>();
  for (const r of results) {
    const key = `${r.targetId}:${r.stageKey}:${r.practiceCompetency ?? ""}`;
    const prev = lastByStage.get(key);
    if (prev !== undefined) improvements.push({ stageKey: r.stageKey, from: prev, to: r.score, delta: Math.round((r.score - prev) * 10) / 10, at: r.createdAt });
    lastByStage.set(key, r.score);
  }

  const stageResults = results.filter((r) => r.stageKey !== "practice");
  const passed = stageResults.filter((r) => r.passed).length;
  const practiceSeconds = results.reduce((s, r) => s + r.durationSeconds, 0);
  const [interview] = await db.select({ n: sql<number>`count(*)::int` }).from(interviewSessions).where(eq(interviewSessions.userId, userId));
  const readinessHistory = await getReadinessHistory(userId, targetIds, f.from);
  const roadmap = await getRoadmapProgress(userId);
  const weekly = await getWeeklyLearning(userId, 12);

  const stageTimeline = stageResults.filter((r) => r.passed).reduce<{ stageKey: string; at: Date; score: number }[]>((acc, r) => (acc.some((x) => x.stageKey === r.stageKey) ? acc : [...acc, { stageKey: r.stageKey, at: r.createdAt, score: r.score }]), []);

  return {
    targets,
    results,
    competencies,
    improvements,
    readinessHistory,
    roadmap,
    weekly,
    stageTimeline,
    totals: {
      attempts: results.length,
      stageAttempts: stageResults.length,
      passed,
      successRate: stageResults.length ? Math.round((passed / stageResults.length) * 100) : null,
      avgScore: results.length ? Math.round((results.reduce((s, r) => s + r.score, 0) / results.length) * 10) / 10 : null,
      practiceSeconds,
      learningMinutes: roadmap.minutesDone,
      interviewSessions: interview.n,
    },
  };
}

export async function getAchievements(userId: string) {
  const all = await db.select().from(achievements).orderBy(asc(achievements.position));
  const mine = await db.select().from(userAchievements).where(eq(userAchievements.userId, userId));
  return all.map((a) => {
    const got = mine.find((m) => m.achievementId === a.id);
    return { ...a, awardedAt: got?.awardedAt ?? null, evidence: got?.evidence ?? null };
  });
}
