import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { careerProfiles, interviewResponses, interviewSessions } from "@/lib/db/schema";
import { evaluateInterviewAnswer, generateInterviewQuestions } from "@/lib/ai/career";
import { interviewTypes, type InterviewFeedback, type InterviewType } from "@/lib/ai/schemas";
import { UserFacingError } from "@/lib/cv/extract";
import { consumeLimit } from "@/lib/limits";
import { getSetting } from "@/lib/settings";
import { getActiveTarget, getRequirementsForTarget } from "./targets";

const QUESTION_COUNT: Record<InterviewType, number> = { hr: 4, technical: 4, behavioral: 4, role_specific: 4, situational: 4, mock_final: 6 };

export function feedbackScore(f: InterviewFeedback): number {
  const dims = [f.relevance, f.clarity, f.completeness, f.technicalAccuracy, f.structure, f.examples];
  return Math.round((dims.reduce((s, d) => s + d.score, 0) / dims.length) * 10);
}

export async function startInterviewSession(userId: string, type: string) {
  if (!interviewTypes.includes(type as InterviewType)) throw new UserFacingError("Choose a valid interview type.");
  const target = await getActiveTarget(userId);
  if (!target) throw new UserFacingError("Choose a target role first so questions can be tailored to it.");
  const limits = await getSetting("usageLimits");
  await consumeLimit(userId, "interview", limits.interviewSessionsPerDay, undefined, "You have reached today's limit for new interview sessions. Please come back tomorrow.");
  const [profile] = await db.select({ p: careerProfiles.confirmedProfile }).from(careerProfiles).where(eq(careerProfiles.userId, userId));
  const requirements = await getRequirementsForTarget(target);
  const previous = await db.select({ questions: interviewSessions.questions }).from(interviewSessions).where(eq(interviewSessions.userId, userId)).orderBy(desc(interviewSessions.createdAt)).limit(6);
  const questions = await generateInterviewQuestions({
    type: type as InterviewType,
    count: QUESTION_COUNT[type as InterviewType],
    roleTitle: target.title,
    requirements: requirements.map((r) => r.name),
    profile: profile?.p ?? null,
    previouslyAsked: previous.flatMap((p) => p.questions.map((q) => q.question)),
    userId,
  });
  if (questions.length === 0) throw new UserFacingError("No questions were generated. Please try again.");
  const [session] = await db.insert(interviewSessions).values({ userId, targetId: target.id, targetTitle: target.title, type, questions }).returning({ id: interviewSessions.id });
  return session.id;
}

export async function getInterviewSession(userId: string, sessionId: string) {
  const session = await db.query.interviewSessions.findFirst({
    where: and(eq(interviewSessions.id, sessionId), eq(interviewSessions.userId, userId)),
    with: { responses: true },
  });
  return session ?? null;
}

export async function answerInterviewQuestion(userId: string, sessionId: string, questionIndex: number, answerText: string, inputMode: "text" | "voice_dictation") {
  const session = await getInterviewSession(userId, sessionId);
  if (!session) throw new UserFacingError("That interview session could not be found.");
  const question = session.questions[questionIndex];
  if (!question) throw new UserFacingError("That question is not part of this session.");
  const text = answerText.trim();
  if (text.length < 20) throw new UserFacingError("Write at least a couple of sentences so there is something to give feedback on.");
  if (text.length > 6000) throw new UserFacingError("That answer is too long. Keep it under 6,000 characters.");
  if (session.responses.some((r) => r.questionIndex === questionIndex && r.feedback)) throw new UserFacingError("This question has already been answered in this session.");

  const feedback = await evaluateInterviewAnswer({ question: question.question, category: question.category, whatGoodLooksLike: question.whatGoodLooksLike, roleTitle: session.targetTitle, answer: text, userId });
  const score = feedbackScore(feedback);
  await db
    .insert(interviewResponses)
    .values({ sessionId, userId, questionIndex, answerText: text, inputMode, feedback, score })
    .onConflictDoUpdate({ target: [interviewResponses.sessionId, interviewResponses.questionIndex], set: { answerText: text, inputMode, feedback, score } });

  const answered = new Set([...session.responses.filter((r) => r.feedback).map((r) => r.questionIndex), questionIndex]);
  if (answered.size >= session.questions.length) {
    const all = await db.select({ score: interviewResponses.score }).from(interviewResponses).where(eq(interviewResponses.sessionId, sessionId));
    const overall = Math.round(all.reduce((s, r) => s + (r.score ?? 0), 0) / Math.max(1, all.length));
    await db.update(interviewSessions).set({ status: "completed", overallScore: overall, completedAt: new Date() }).where(eq(interviewSessions.id, sessionId));
  }
  return { feedback, score, whatGoodLooksLike: question.whatGoodLooksLike };
}

export async function listInterviewSessions(userId: string, limit = 30) {
  const rows = await db.query.interviewSessions.findMany({
    where: eq(interviewSessions.userId, userId),
    orderBy: [desc(interviewSessions.createdAt)],
    limit,
    with: { responses: { columns: { questionIndex: true, score: true } } },
  });
  return rows.map((r) => ({ id: r.id, type: r.type, targetTitle: r.targetTitle, status: r.status, overallScore: r.overallScore, createdAt: r.createdAt, questionCount: r.questions.length, answered: r.responses.length }));
}

export async function deleteInterviewSession(userId: string, sessionId: string) {
  await db.delete(interviewSessions).where(and(eq(interviewSessions.id, sessionId), eq(interviewSessions.userId, userId)));
}
