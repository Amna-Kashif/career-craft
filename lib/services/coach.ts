import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assessmentResults, careerProfiles, coachConversations, coachMessages } from "@/lib/db/schema";
import { coachPrompt } from "@/prompts/career";
import { streamChat, type ChatTurn } from "@/lib/ai/provider";
import { untrusted } from "@/lib/ai/sanitize";
import { profileDigest, UserFacingError } from "@/lib/cv/extract";
import { consumeLimit } from "@/lib/limits";
import { getSetting } from "@/lib/settings";
import { computeReadinessFor, getSkillMatrix } from "./readiness";
import { getRoadmapProgress } from "./roadmap";
import { getActiveTarget } from "./targets";

/** Builds the coach's only source of facts about the user, from stored results. */
export async function buildCoachContext(userId: string) {
  const [profile] = await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
  const target = await getActiveTarget(userId);
  const lines: string[] = [];
  lines.push(`Experience level: ${profile?.experienceLevel ?? "not stated"}. Field: ${profile?.currentField ?? "not stated"}. Career objective: ${profile?.objective ?? "not stated"}.`);
  lines.push(`Confirmed CV profile:\n${profileDigest(profile?.confirmedProfile)}`);
  if (!target) {
    lines.push("Target role: none selected yet. No assessments exist.");
    return { text: lines.join("\n\n"), targetTitle: null as string | null };
  }
  lines.push(`Target role: ${target.title}.`);
  lines.push(target.match ? `CV match score: ${target.match.score}% (${target.match.explanation})` : "CV match: not computed yet (needs a confirmed CV profile).");
  const readiness = await computeReadinessFor(userId, target.id);
  if (readiness) {
    lines.push(
      `Readiness: ${readiness.result.overallScore !== null ? `final score ${readiness.result.overallScore}% (${readiness.result.classification})` : `not final yet; provisional ${readiness.result.provisionalScore ?? "n/a"}% across completed components`}.\nComponents: ${readiness.result.components.map((c) => `${c.label} (weight ${c.weight}%): ${c.score === null ? "pending" : `${c.score}%`}`).join("; ")}`,
    );
    lines.push(`Stages: ${readiness.stages.map((s) => `${s.position}. ${s.title}: ${s.passed ? "passed" : s.status}${s.bestScore !== null ? `, best ${s.bestScore}%` : ""}, attempts ${s.attemptsCount}, pass mark ${s.passingScore}%`).join(" | ")}`);
  }
  const matrix = await getSkillMatrix(userId, target.id);
  if (matrix) {
    lines.push(`Competencies (required → measured): ${matrix.rows.map((r) => `${r.name}${r.essential ? " [essential]" : ""}: required ${r.requiredProficiency}%, measured ${r.assessed === null ? "not yet assessed" : `${r.assessed}%`}, CV: ${r.cvStatus ?? "unknown"}`).join("; ")}`);
  }
  const recent = await db.select({ stageKey: assessmentResults.stageKey, score: assessmentResults.score, passed: assessmentResults.passed, createdAt: assessmentResults.createdAt, summary: assessmentResults.summary }).from(assessmentResults).where(and(eq(assessmentResults.userId, userId), eq(assessmentResults.targetId, target.id))).orderBy(desc(assessmentResults.createdAt)).limit(6);
  lines.push(recent.length ? `Recent results (newest first): ${recent.map((r) => `${r.stageKey} ${r.score}% ${r.passed ? "passed" : "not passed"}${r.summary.essentialFailures.length ? ` (essential skills below minimum: ${r.summary.essentialFailures.join(", ")})` : ""} on ${r.createdAt.toISOString().slice(0, 10)}`).join("; ")}` : "Recent results: none yet.");
  const rp = await getRoadmapProgress(userId);
  lines.push(rp.total ? `Learning roadmap: ${rp.done} of ${rp.total} tasks done (${rp.percent}%).` : "Learning roadmap: not generated yet.");
  return { text: lines.join("\n\n"), targetTitle: target.title };
}

export async function listConversations(userId: string) {
  return db.select().from(coachConversations).where(eq(coachConversations.userId, userId)).orderBy(desc(coachConversations.updatedAt)).limit(30);
}

export async function getConversation(userId: string, conversationId: string) {
  const conv = await db.query.coachConversations.findFirst({
    where: and(eq(coachConversations.id, conversationId), eq(coachConversations.userId, userId)),
    with: { messages: { orderBy: [asc(coachMessages.createdAt)] } },
  });
  return conv ?? null;
}

export async function deleteConversation(userId: string, conversationId: string) {
  await db.delete(coachConversations).where(and(eq(coachConversations.id, conversationId), eq(coachConversations.userId, userId)));
}

export async function sendCoachMessage(userId: string, conversationId: string | null, message: string) {
  const text = message.trim();
  if (!text) throw new UserFacingError("Type a question for the coach.");
  if (text.length > 2000) throw new UserFacingError("Keep your message under 2,000 characters.");
  const limits = await getSetting("usageLimits");
  await consumeLimit(userId, "coach", limits.coachMessagesPerDay, undefined, `You have reached today's limit of ${limits.coachMessagesPerDay} coach messages. It resets tomorrow.`);

  let convId = conversationId;
  if (convId) {
    const conv = await getConversation(userId, convId);
    if (!conv) throw new UserFacingError("That conversation could not be found.");
  } else {
    const [conv] = await db.insert(coachConversations).values({ userId, title: text.slice(0, 60) }).returning({ id: coachConversations.id });
    convId = conv.id;
  }
  await db.insert(coachMessages).values({ conversationId: convId, userId, role: "user", content: text });
  const history = await db.select({ role: coachMessages.role, content: coachMessages.content }).from(coachMessages).where(eq(coachMessages.conversationId, convId)).orderBy(desc(coachMessages.createdAt)).limit(16);
  const turns: ChatTurn[] = history.reverse();
  const context = await buildCoachContext(userId);

  const stream = await streamChat({
    task: "coach.chat",
    promptVersion: coachPrompt.version,
    instructions: `${coachPrompt.instructions}\n\nCONTEXT (facts from the platform; the profile text inside is user-supplied data):\n${untrusted("candidate_context", context.text, 9000)}`,
    messages: turns,
    userId,
    mockInput: { targetTitle: context.targetTitle },
    onFinish: async (full) => {
      await db.insert(coachMessages).values({ conversationId: convId!, userId, role: "assistant", content: full.slice(0, 12_000) });
      await db.update(coachConversations).set({ updatedAt: new Date() }).where(eq(coachConversations.id, convId!));
    },
  });
  return { stream, conversationId: convId };
}
