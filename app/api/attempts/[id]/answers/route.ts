import { z } from "zod";
import { userRoute } from "@/lib/actions/run";
import { UserFacingError } from "@/lib/cv/extract";
import { saveAnswer } from "@/lib/services/assessments";

const body = z.object({ questionId: z.string().min(1).max(80), answer: z.unknown(), flagged: z.boolean().optional() });

/** Autosave one answer. Rejected once the attempt is submitted or the server-side deadline has passed. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return userRoute("attempt.autosave", async (user) => {
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new UserFacingError("That answer could not be saved.");
    return saveAnswer(user.id, id, parsed.data.questionId, parsed.data.answer ?? {}, parsed.data.flagged);
  });
}
