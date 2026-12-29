import "server-only";
import { after } from "next/server";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { jobs, type JobType } from "@/lib/db/schema";
import { AiUnavailableError } from "@/lib/ai/provider";
import { UserFacingError } from "@/lib/cv/extract";
import { logError } from "@/lib/services/platform";

/**
 * Durable background jobs backed by Postgres.
 * - A job row is written before any work starts, so progress survives refreshes and restarts.
 * - `kick` runs the job after the response is sent (Next.js `after`, kept alive by the platform).
 * - A cron endpoint (/api/cron/jobs) picks up anything left queued or stuck, so no job is lost
 *   if an instance is recycled mid-run.
 * - `dedupeKey` prevents duplicate AI generation for the same entity.
 */

export type JobHandler = (payload: Record<string, string>, ctx: { jobId: string; userId: string; progress: (stage: string, pct: number) => Promise<void> }) => Promise<void>;

const STALE_MS = 6 * 60 * 1000;
const MAX_ATTEMPTS = 3;

export async function enqueueJob(input: { userId: string; type: JobType; payload: Record<string, string>; dedupeKey: string }): Promise<{ jobId: string; existing: boolean }> {
  const [active] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.dedupeKey, input.dedupeKey), inArray(jobs.status, ["queued", "running"])));
  if (active) return { jobId: active.id, existing: true };
  const [row] = await db.insert(jobs).values({ ...input, stage: "Queued" }).returning({ id: jobs.id });
  kick(row.id);
  return { jobId: row.id, existing: false };
}

async function claim(jobId: string) {
  const staleBefore = new Date(Date.now() - STALE_MS);
  const [row] = await db
    .update(jobs)
    .set({ status: "running", lockedAt: new Date(), attempts: sql`${jobs.attempts} + 1`, error: null })
    .where(and(eq(jobs.id, jobId), or(eq(jobs.status, "queued"), and(eq(jobs.status, "running"), lt(jobs.lockedAt, staleBefore)))))
    .returning();
  return row;
}

export async function runJob(jobId: string): Promise<void> {
  const job = await claim(jobId);
  if (!job) return; // another worker has it, or it already finished
  const { handlers } = await import("./handlers");
  const progress = async (stage: string, pct: number) => {
    await db.update(jobs).set({ stage, progress: Math.max(0, Math.min(100, Math.round(pct))), lockedAt: new Date() }).where(eq(jobs.id, jobId));
  };
  try {
    await handlers[job.type](job.payload, { jobId, userId: job.userId, progress });
    await db.update(jobs).set({ status: "succeeded", stage: "Complete", progress: 100, lockedAt: null }).where(eq(jobs.id, jobId));
  } catch (e) {
    const userMessage =
      e instanceof AiUnavailableError ? e.userMessage : e instanceof UserFacingError ? e.message : "Something went wrong while processing this request. Please try again.";
    if (!(e instanceof UserFacingError)) await logError(`job:${job.type}`, e, { jobId });
    await db.update(jobs).set({ status: "failed", stage: "Failed", error: userMessage, lockedAt: null }).where(eq(jobs.id, jobId));
  }
}

/** Start the job once the current response has been sent. */
export function kick(jobId: string) {
  try {
    after(() => runJob(jobId));
  } catch {
    // Outside a request scope (e.g. enqueued from within another job): run detached.
    void runJob(jobId).catch((e) => logError("job:kick", e, { jobId }));
  }
}

/** Latest job for an entity, used by status endpoints to show real progress. */
export async function getLatestJobByKey(userId: string, dedupeKey: string) {
  const [row] = await db
    .select({ id: jobs.id, status: jobs.status, stage: jobs.stage, progress: jobs.progress, error: jobs.error, createdAt: jobs.createdAt })
    .from(jobs)
    .where(and(eq(jobs.userId, userId), eq(jobs.dedupeKey, dedupeKey)))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  // A queued job nobody picked up (instance recycled) is started on the next poll.
  if (row && row.status === "queued" && Date.now() - row.createdAt.getTime() > 8000) kick(row.id);
  return row ?? null;
}

/** Cron sweep: run queued jobs that were never picked up and re-run stale ones (bounded attempts). */
export async function sweepJobs(limit = 5) {
  const staleBefore = new Date(Date.now() - STALE_MS);
  await db
    .update(jobs)
    .set({ status: "failed", stage: "Failed", error: "This task did not finish. Please try again." })
    .where(and(eq(jobs.status, "running"), lt(jobs.lockedAt, staleBefore), sql`${jobs.attempts} >= ${MAX_ATTEMPTS}`));
  const pending = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(or(and(eq(jobs.status, "queued"), lt(jobs.createdAt, new Date(Date.now() - 20_000))), and(eq(jobs.status, "running"), lt(jobs.lockedAt, staleBefore))))
    .limit(limit);
  for (const j of pending) await runJob(j.id);
  return pending.length;
}

export async function getJobForUser(jobId: string, userId: string) {
  const [row] = await db
    .select({ id: jobs.id, type: jobs.type, status: jobs.status, stage: jobs.stage, progress: jobs.progress, error: jobs.error, payload: jobs.payload })
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.userId, userId)));
  return row ?? null;
}
