import { userRoute } from "@/lib/actions/run";
import { UserFacingError } from "@/lib/cv/extract";
import { getLatestJobByKey } from "@/lib/jobs";
import { expireIfNeeded, getOwnedAttempt } from "@/lib/services/assessments";

export const maxDuration = 300;

/** Attempt lifecycle for polling: status, server time, deadline and live generation/grading progress. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return userRoute("attempt.status", async (user) => {
    let attempt = await getOwnedAttempt(user.id, id);
    if (!attempt) throw new UserFacingError("That attempt could not be found.");
    attempt = await expireIfNeeded(attempt);
    const key = attempt.status === "generating" || attempt.status === "generation_failed" ? `attempt.generate:${id}` : attempt.status === "grading" ? `attempt.grade:${id}` : null;
    const job = key ? await getLatestJobByKey(user.id, key) : null;
    return {
      status: attempt.status,
      error: attempt.error,
      serverNow: new Date().toISOString(),
      deadlineAt: attempt.deadlineAt?.toISOString() ?? null,
      job: job ? { status: job.status, stage: job.stage, progress: job.progress, error: job.error } : null,
    };
  });
}
