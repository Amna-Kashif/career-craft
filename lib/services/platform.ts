import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  achievements,
  assessmentResults,
  auditLogs,
  careerProfiles,
  defaultNotificationPrefs,
  errorLogs,
  notifications,
  roadmapTasks,
  userAchievements,
  users,
  type NotificationPrefs,
  type NotificationType,
} from "@/lib/db/schema";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";

/* ── Audit & error logs ── */
export async function audit(actorId: string | null, action: string, entityType: string, entityId?: string | null, meta: Record<string, unknown> = {}) {
  try {
    await db.insert(auditLogs).values({ actorId, action, entityType, entityId: entityId ?? null, meta });
  } catch (e) {
    console.error("[audit] write failed", e);
  }
}

export async function logError(source: string, error: unknown, meta: Record<string, unknown> = {}) {
  const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 1000);
  console.error(`[${source}]`, error);
  try {
    await db.insert(errorLogs).values({ source, message, meta });
  } catch {
    /* logging must never throw */
  }
}

/* ── Notifications ── */
const PREF_FOR: Partial<Record<NotificationType, keyof NotificationPrefs>> = {
  cv_analysis: "cvAnalysis",
  assessment_generated: "assessments",
  assessment_results: "assessments",
  stage_unlocked: "stageUnlocked",
  learning_reminder: "learningReminders",
  roadmap_update: "roadmapUpdates",
  achievement: "achievements",
};

export async function notify(userId: string, n: { type: NotificationType; title: string; body?: string; href?: string }) {
  try {
    const [row] = await db
      .select({ prefs: careerProfiles.notificationPrefs, email: users.email })
      .from(users)
      .leftJoin(careerProfiles, eq(careerProfiles.userId, users.id))
      .where(eq(users.id, userId));
    if (!row) return;
    const prefs = { ...defaultNotificationPrefs, ...(row.prefs ?? {}) };
    const key = PREF_FOR[n.type];
    if (key && prefs[key] === false) return;
    await db.insert(notifications).values({ userId, type: n.type, title: n.title, body: n.body ?? "", href: n.href ?? null });
    if (prefs.email) {
      await sendEmail({
        to: row.email,
        subject: n.title,
        title: n.title,
        body: n.body ?? "",
        cta: n.href ? { label: "Open CareerCraft AI", url: new URL(n.href, env.appUrl).toString() } : undefined,
      }).catch((e) => logError("email", e));
    }
  } catch (e) {
    await logError("notify", e);
  }
}

/* ── Achievements: awarded only from verified database state ── */
async function award(userId: string, key: string, evidence: string) {
  const [ach] = await db.select().from(achievements).where(eq(achievements.key, key));
  if (!ach) return;
  const inserted = await db.insert(userAchievements).values({ userId, achievementId: ach.id, evidence }).onConflictDoNothing().returning();
  if (inserted.length) {
    await notify(userId, { type: "achievement", title: `Achievement unlocked: ${ach.title}`, body: ach.description, href: "/dashboard/achievements" });
  }
}

export async function evaluateAchievements(userId: string, event?: { stageKey?: string; score?: number; passed?: boolean; previousBest?: number | null; pathwayComplete?: boolean }) {
  try {
    if (event?.passed && event.stageKey) {
      const score = event.score ?? 0;
      if (event.stageKey === "foundation" && score >= 85) await award(userId, "foundation_master", `Foundation assessment score ${score}%`);
      if (event.stageKey === "role_skills") await award(userId, "role_specialist", `Role-specific skills passed with ${score}%`);
      if (event.stageKey === "applied") await award(userId, "problem_solver", `Applied problem-solving passed with ${score}%`);
      if (event.stageKey === "interview") await award(userId, "interview_ready", `Interview readiness passed with ${score}%`);
    }
    if (typeof event?.score === "number" && typeof event.previousBest === "number") {
      const gain = event.score - event.previousBest;
      if (gain >= 10) await award(userId, "skill_improvement_10", `Improved ${event.stageKey} from ${event.previousBest}% to ${event.score}%`);
      if (gain >= 25) await award(userId, "skill_improvement_25", `Improved ${event.stageKey} from ${event.previousBest}% to ${event.score}%`);
    }
    if (event?.pathwayComplete) await award(userId, "pathway_complete", "All six stages completed");

    const [{ days }] = await db
      .select({ days: sql<number>`count(distinct date_trunc('day', ${roadmapTasks.completedAt}))::int` })
      .from(roadmapTasks)
      .where(and(eq(roadmapTasks.userId, userId), eq(roadmapTasks.status, "done")));
    if (days >= 5) await award(userId, "consistent_learner", `Learning tasks completed on ${days} different days`);
  } catch (e) {
    await logError("achievements", e);
  }
}

export async function countGradedAttempts(userId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(assessmentResults).where(eq(assessmentResults.userId, userId));
  return n;
}
