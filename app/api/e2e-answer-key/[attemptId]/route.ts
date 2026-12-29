import { asc, eq, inArray } from "drizzle-orm";
import { assertUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { generatedQuestions, questionOptions } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getOwnedAttempt } from "@/lib/services/assessments";

/**
 * TEST SUPPORT ONLY. Lets the automated browser tests answer real bank questions correctly.
 * It exists only while AI_PROVIDER=mock, a mode that lib/env.ts refuses in production, so in any
 * real deployment this route returns 404. Even then it serves only the signed-in owner's own attempt.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ attemptId: string }> }) {
  if (env.ai.provider !== "mock") return new Response("Not found", { status: 404 });
  const user = await assertUser().catch(() => null);
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { attemptId } = await ctx.params;
  const attempt = await getOwnedAttempt(user.id, attemptId);
  if (!attempt) return new Response("Not found", { status: 404 });
  const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attemptId)).orderBy(asc(generatedQuestions.position));
  const opts = qs.length ? await db.select().from(questionOptions).where(inArray(questionOptions.questionId, qs.map((q) => q.id))) : [];
  return Response.json(qs.map((q) => ({ text: q.text, correct: opts.filter((o) => o.questionId === q.id && o.isCorrect).map((o) => o.text), wrong: opts.filter((o) => o.questionId === q.id && !o.isCorrect).map((o) => o.text) })));
}
