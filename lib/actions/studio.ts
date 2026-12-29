"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cvSuggestionsSchema } from "@/lib/ai/schemas";
import { UserFacingError } from "@/lib/cv/extract";
import { generateRecommendations, getCvSuggestions, saveImprovedCv } from "@/lib/services/account";
import { deleteConversation } from "@/lib/services/coach";
import { answerInterviewQuestion, deleteInterviewSession, startInterviewSession } from "@/lib/services/interview";
import { userAction } from "./run";

export async function startInterviewAction(type: string) {
  return userAction("interview.start", async (u) => ({ sessionId: await startInterviewSession(u.id, String(type)) }));
}

/** Returns AI feedback for one answer: { feedback, score (0-100), whatGoodLooksLike }. */
export async function answerInterviewAction(sessionId: string, questionIndex: number, answerText: string, inputMode: "text" | "voice_dictation") {
  return userAction("interview.answer", async (u) => {
    const r = await answerInterviewQuestion(u.id, String(sessionId), Number(questionIndex), String(answerText), inputMode === "voice_dictation" ? "voice_dictation" : "text");
    revalidatePath("/interview-studio", "layout");
    return r;
  });
}

export async function deleteInterviewAction(sessionId: string) {
  return userAction("interview.delete", async (u) => {
    await deleteInterviewSession(u.id, String(sessionId));
    revalidatePath("/interview-studio", "layout");
  });
}

export async function deleteConversationAction(conversationId: string) {
  return userAction("coach.delete", async (u) => {
    await deleteConversation(u.id, String(conversationId));
    revalidatePath("/dashboard/coach");
  });
}

/** Returns CvSuggestion[] for a confirmed CV version. */
export async function getCvSuggestionsAction(versionId: string) {
  return userAction("studio.suggest", async (u) => getCvSuggestions(u.id, String(versionId)));
}

const acceptedSchema = z
  .array(z.object({ suggestion: cvSuggestionsSchema.shape.suggestions.element, userText: z.string().max(1500).optional(), confirmedTrue: z.boolean().optional() }))
  .max(30);

/** Saves accepted suggestions as a new CV version. Returns { versionId, cvId, versionNo }. */
export async function saveImprovedCvAction(versionId: string, accepted: unknown) {
  return userAction("studio.save", async (u) => {
    const parsed = acceptedSchema.safeParse(accepted);
    if (!parsed.success) throw new UserFacingError("Those suggestions could not be saved. Please refresh and try again.");
    const r = await saveImprovedCv(u.id, String(versionId), parsed.data);
    revalidatePath("/dashboard", "layout");
    return r;
  });
}

export async function generateRecommendationsAction() {
  return userAction("recommend", async (u) => {
    const items = await generateRecommendations(u.id);
    revalidatePath("/dashboard", "layout");
    return items;
  });
}
