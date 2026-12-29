import { and, eq, lt, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { assessmentAttempts } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { sweepJobs } from "@/lib/jobs";
import { submitAttempt } from "@/lib/services/assessments";

export const maxDuration = 300;

/**
 * Scheduled sweep (see vercel.json): recovers queued/stale background jobs and auto-submits
 * timed attempts whose server-side deadline passed while the browser was closed.
 * Protected by CRON_SECRET (Vercel Cron sends it as a Bearer token).
 */
export async function GET(request: Request) {
  if (env.isProd || env.cronSecret) {
    if (!env.cronSecret || request.headers.get("authorization") !== `Bearer ${env.cronSecret}`) return new Response("Unauthorized", { status: 401 });
  }
  const jobs = await sweepJobs(5);
  const overdue = await db
    .select({ id: assessmentAttempts.id, userId: assessmentAttempts.userId })
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.status, "in_progress"), isNotNull(assessmentAttempts.deadlineAt), lt(assessmentAttempts.deadlineAt, new Date(Date.now() - 30_000))))
    .limit(20);
  for (const a of overdue) await submitAttempt(a.userId, a.id, `auto:${a.id}`, true).catch(() => undefined);
  return Response.json({ ok: true, jobs, autoSubmitted: overdue.length });
}
