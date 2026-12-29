import { userRoute } from "@/lib/actions/run";
import { UserFacingError } from "@/lib/cv/extract";
import { getJobForUser, kick } from "@/lib/jobs";

export const maxDuration = 300;

/** Poll a background job the caller owns: { status, stage, progress, error }. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return userRoute("job.status", async (user) => {
    const job = await getJobForUser(id, user.id);
    if (!job) throw new UserFacingError("That task could not be found.");
    if (job.status === "queued") kick(job.id); // picks the job up if the original instance went away
    return { id: job.id, type: job.type, status: job.status, stage: job.stage, progress: job.progress, error: job.error };
  });
}
