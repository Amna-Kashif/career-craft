"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { UserFacingError } from "@/lib/cv/extract";
import {
  beginAttempt,
  flagQuestion,
  requestAnswerReview,
  retryGeneration,
  retryGrading,
  startBankPracticeAttempt,
  startPracticeAttempt,
  startStageAttempt,
  submitAttempt,
} from "@/lib/services/assessments";
import { generateReadinessReport } from "@/lib/services/readiness";
import { requestRoadmap, setTaskStatus } from "@/lib/services/roadmap";
import { getActiveTarget } from "@/lib/services/targets";
import { userAction } from "./run";

const refresh = () => revalidatePath("/dashboard", "layout");

/** Creates (or returns the already-open) attempt for a stage. Progression is checked on the server. */
export async function startStageAction(assessmentId: string) {
  return userAction("attempt.startStage", async (u) => {
    const r = await startStageAttempt(u.id, String(assessmentId));
    refresh();
    return r;
  });
}

export async function startPracticeAction(competency: string) {
  return userAction("attempt.startPractice", async (u) => {
    const target = await getActiveTarget(u.id);
    if (!target) throw new UserFacingError("Choose a target role first.");
    return startPracticeAttempt(u.id, target.id, String(competency));
  });
}

const practiceSchema = z.object({
  mode: z.enum(["category", "subcategory", "random", "weak"]),
  categorySlug: z.string().max(80).optional(),
  subcategorySlug: z.string().max(80).optional(),
  levels: z.array(z.union([z.literal(1), z.literal(2), z.literal(3)])).max(3),
  count: z.coerce.number().int().min(3).max(40),
  timed: z.boolean(),
});

/** Practice from the question bank. Ready immediately: no AI request and no waiting. */
export async function startBankPracticeAction(scope: unknown) {
  return userAction("attempt.startBankPractice", async (u) => {
    const parsed = practiceSchema.safeParse(scope);
    if (!parsed.success) throw new UserFacingError("Check the practice settings: choose between 3 and 40 questions.");
    const r = await startBankPracticeAttempt(u.id, parsed.data);
    refresh();
    return r;
  });
}

/** Starts the server-side clock. Idempotent. */
export async function beginAttemptAction(attemptId: string) {
  return userAction("attempt.begin", async (u) => {
    const a = await beginAttempt(u.id, String(attemptId));
    return { status: a.status, deadlineAt: a.deadlineAt?.toISOString() ?? null };
  });
}

/** Idempotent: `submissionKey` is generated once per attempt in the browser; repeats report the existing state. */
export async function submitAttemptAction(attemptId: string, submissionKey: string) {
  return userAction("attempt.submit", async (u) => {
    const r = await submitAttempt(u.id, String(attemptId), String(submissionKey));
    refresh();
    return r;
  });
}

export async function retryGenerationAction(attemptId: string) {
  return userAction("attempt.retryGeneration", async (u) => {
    await retryGeneration(u.id, String(attemptId));
  });
}

export async function retryGradingAction(attemptId: string) {
  return userAction("attempt.retryGrading", async (u) => {
    await retryGrading(u.id, String(attemptId));
  });
}

export async function flagQuestionAction(questionId: string, reason: string) {
  return userAction("question.flag", async (u) => {
    await flagQuestion(u.id, String(questionId), String(reason));
  });
}

export async function requestReviewAction(answerId: string, reason: string) {
  return userAction("answer.review", async (u) => {
    await requestAnswerReview(u.id, String(answerId), String(reason));
  });
}

/** Computes the report and writes the AI narrative for the active target. */
export async function generateReportAction() {
  return userAction("readiness.generate", async (u) => {
    const target = await getActiveTarget(u.id);
    if (!target) throw new UserFacingError("Choose a target role first.");
    const row = await generateReadinessReport(u.id, target.id);
    refresh();
    return { reportId: row.id };
  });
}

export async function requestRoadmapAction(hoursPerWeek: number) {
  return userAction("roadmap.request", async (u) => {
    const target = await getActiveTarget(u.id);
    if (!target) throw new UserFacingError("Choose a target role first.");
    const { jobId } = await requestRoadmap(u.id, target.id, Number(hoursPerWeek));
    return { jobId };
  });
}

export async function setTaskStatusAction(taskId: string, status: "todo" | "done") {
  return userAction("roadmap.task", async (u) => {
    await setTaskStatus(u.id, String(taskId), status === "done" ? "done" : "todo");
    refresh();
  });
}
