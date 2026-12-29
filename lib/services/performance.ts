import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { competencyScores, generatedQuestions, userAnswers } from "@/lib/db/schema";
import { isObjective } from "@/lib/ai/schemas";
import type { CompetencyHistory } from "@/lib/scoring/adaptive";

/** Latest measured standing per competency for a target: marks over the three most recent attempts that tested it. */
export async function getCompetencyHistory(userId: string, targetId: string): Promise<Record<string, CompetencyHistory>> {
  const rows = await db
    .select()
    .from(competencyScores)
    .where(and(eq(competencyScores.userId, userId), eq(competencyScores.targetId, targetId)))
    .orderBy(desc(competencyScores.createdAt));
  const out: Record<string, { awarded: number; possible: number; attempts: number }> = {};
  for (const r of rows) {
    const c = (out[r.competency] ??= { awarded: 0, possible: 0, attempts: 0 });
    if (c.attempts >= 3) continue;
    c.awarded += r.awarded;
    c.possible += r.possible;
    c.attempts += 1;
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { percent: v.possible > 0 ? Math.round((v.awarded / v.possible) * 1000) / 10 : 0, attempts: v.attempts }]));
}

export async function theoryVsApplied(userId: string, targetId: string) {
  const rows = await db
    .select({ type: generatedQuestions.type, awarded: sql<number>`coalesce(sum(${userAnswers.awardedMarks}), 0)::float`, possible: sql<number>`coalesce(sum(${generatedQuestions.maxMarks}), 0)::float` })
    .from(userAnswers)
    .innerJoin(generatedQuestions, eq(generatedQuestions.id, userAnswers.questionId))
    .where(and(eq(userAnswers.userId, userId), eq(generatedQuestions.targetId, targetId), sql`${userAnswers.awardedMarks} is not null`))
    .groupBy(generatedQuestions.type);
  let ta = 0;
  let tp = 0;
  let aa = 0;
  let ap = 0;
  for (const r of rows) {
    if (isObjective(r.type)) {
      ta += r.awarded;
      tp += r.possible;
    } else {
      aa += r.awarded;
      ap += r.possible;
    }
  }
  return { theoryPercent: tp >= 6 ? (ta / tp) * 100 : null, appliedPercent: ap >= 8 ? (aa / ap) * 100 : null };
}

