import { and, asc, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Lets a test make the AI provider fail on demand, to exercise the "provider unavailable" path.
const ai = vi.hoisted(() => ({ fail: false }));
vi.mock("@/lib/ai/assessment", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/assessment")>();
  const { AiUnavailableError, AI_RETRY } = await import("@/lib/ai/provider");
  return {
    ...actual,
    generateQuestionBatch: (...args: Parameters<typeof actual.generateQuestionBatch>) => {
      if (ai.fail) throw new AiUnavailableError(AI_RETRY);
      return actual.generateQuestionBatch(...args);
    },
  };
});
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined }));

import { UserFacingError } from "@/lib/cv/extract";
import { db } from "@/lib/db";
import {
  aiGenerationLogs,
  assessmentAttempts,
  assessmentResults,
  assessments,
  assessmentStages,
  careerProfiles,
  competencyScores,
  cvAnalyses,
  cvVersions,
  generatedQuestions,
  gradingRubrics,
  notifications,
  questionOptions,
  readinessReports,
  targetRoles,
  userAnswers,
  users,
  type AnswerValue,
} from "@/lib/db/schema";
import { exportAccountData, deleteAccount } from "@/lib/services/account";
import {
  beginAttempt,
  getAttemptForTaking,
  getAttemptResult,
  getOwnedAttempt,
  getPathwayView,
  requestAnswerReview,
  recomputeAttemptResult,
  saveAnswer,
  startPracticeAttempt,
  startStageAttempt,
  submitAttempt,
  retryGeneration,
} from "@/lib/services/assessments";
import { confirmCvVersion, createCvUpload, deleteCv, getCvDetail, getOwnedVersion, listCvs } from "@/lib/services/cv";
import { computeReadinessFor, generateReadinessReport, getSkillMatrix } from "@/lib/services/readiness";
import { getActiveRoadmap, requestRoadmap, setTaskStatus } from "@/lib/services/roadmap";
import { createTargetFromJobDescription, createTargetFromRole, getOwnedTarget } from "@/lib/services/targets";
import { answerInterviewQuestion, getInterviewSession, startInterviewSession } from "@/lib/services/interview";
import { createUser, finishJob, finishJobsFor, makeCvPdf, setupDatabase } from "../helpers/db";

let userId: string;
let otherId: string;
let cvId: string;
let versionId: string;
let targetId: string;

/** Answers every question in an attempt. `correct` uses the stored keys (which only the server can read). */
async function answerAll(uid: string, attemptId: string, correct: boolean) {
  const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attemptId)).orderBy(asc(generatedQuestions.position));
  const opts = await db.select().from(questionOptions).where(inArray(questionOptions.questionId, qs.map((q) => q.id)));
  for (const q of qs) {
    const mine = opts.filter((o) => o.questionId === q.id);
    let answer: AnswerValue;
    if (q.answerKey.kind === "options") answer = { optionIds: mine.filter((o) => o.isCorrect === correct).map((o) => o.id).slice(0, correct ? 9 : 1) };
    else if (q.answerKey.kind === "boolean") answer = { bool: correct ? q.answerKey.value : !q.answerKey.value };
    else if (q.answerKey.kind === "numeric") answer = { number: correct ? q.answerKey.value : q.answerKey.value + 1000 };
    else answer = { text: correct ? "I would break the problem into parts, gather the relevant figures, compare options and recommend one with reasons." : "idk" };
    await saveAnswer(uid, attemptId, q.id, answer);
  }
  return qs;
}

async function generate(uid: string, assessmentId: string) {
  const { attemptId } = await startStageAttempt(uid, assessmentId);
  await finishJobsFor(uid);
  return attemptId;
}

async function takeStage(uid: string, tid: string, key: string, correct: boolean) {
  const stage = (await getPathwayView(uid, tid)).find((s) => s.key === key)!;
  const attemptId = await generate(uid, stage.assessmentId);
  await beginAttempt(uid, attemptId);
  await answerAll(uid, attemptId, correct);
  await submitAttempt(uid, attemptId, `key-${attemptId}`);
  await finishJobsFor(uid);
  return attemptId;
}

/** This file covers the AI question writer, which stays available when an administrator switches a stage to "AI". Bank-based stages are covered in bank.test.ts. */
const AI_STAGES = {
  foundation: { count: 12, time: 25, base: 2, mix: { mcq_single: 6, mcq_multi: 2, true_false: 2, numerical: 2 } },
  role_skills: { count: 12, time: 35, base: 3, mix: { mcq_single: 4, mcq_multi: 2, numerical: 2, short_answer: 2, scenario: 2 } },
  applied: { count: 6, time: 45, base: 3, mix: { scenario: 2, case_study: 2, problem_solving: 1, practical_task: 1 } },
  interview: { count: 6, time: 40, base: 3, mix: { short_answer: 3, scenario: 3 } },
  final: { count: 14, time: 50, base: 3, mix: { mcq_single: 4, mcq_multi: 2, numerical: 2, short_answer: 2, scenario: 2, case_study: 2 } },
} as const;

beforeAll(async () => {
  await setupDatabase();
  for (const [key, c] of Object.entries(AI_STAGES)) {
    await db.update(assessmentStages).set({ questionSource: "ai", bankKinds: [], questionCount: c.count, timeLimitMinutes: c.time, baseDifficulty: c.base, questionMix: c.mix }).where(eq(assessmentStages.key, key as never));
  }
  userId = await createUser("Test Candidate");
  otherId = await createUser("Other Person");
  await db.insert(careerProfiles).values([{ userId, experienceLevel: "Fresh graduate" }, { userId: otherId }]);
});

describe("CV upload and analysis", () => {
  it("rejects invalid files before anything is stored", async () => {
    await expect(createCvUpload(userId, { fileName: "cv.exe", mime: "application/octet-stream", bytes: new Uint8Array([1, 2, 3]) })).rejects.toThrow(/Unsupported file type/);
    await expect(createCvUpload(userId, { fileName: "cv.pdf", mime: "application/pdf", bytes: new TextEncoder().encode("not really a pdf") })).rejects.toThrow(/does not match its extension/);
    expect(await listCvs(userId)).toHaveLength(0);
  });

  it("stores the file, extracts text and produces a profile for review", async () => {
    const res = await createCvUpload(userId, { fileName: "My CV.pdf", mime: "application/pdf", bytes: await makeCvPdf() });
    cvId = res.cvId;
    versionId = res.versionId;
    const job = await finishJob(res.jobId);
    expect(job.status).toBe("succeeded");
    const v = (await getOwnedVersion(userId, versionId))!;
    expect(v.status).toBe("review");
    expect(v.extractedText).toContain("Finance Intern");
    expect(v.parsed?.tools).toContain("Excel");
    expect(v.confirmed).toBeNull();
  });

  it("fails clearly on a scanned/empty PDF instead of inventing a profile", async () => {
    const res = await createCvUpload(userId, { fileName: "scan.pdf", mime: "application/pdf", bytes: await makeCvPdf(["Hi"]) });
    const job = await finishJob(res.jobId);
    expect(job.status).toBe("failed");
    expect(job.error).toMatch(/scanned image/);
    const v = (await getOwnedVersion(userId, res.versionId))!;
    expect(v.status).toBe("failed");
    expect(v.parsed).toBeNull();
    await deleteCv(userId, res.cvId);
  });

  it("uses the user-confirmed profile, activates the CV and analyses it", async () => {
    const v = (await getOwnedVersion(userId, versionId))!;
    const edited = { ...v.parsed!, technicalSkills: [...v.parsed!.technicalSkills, "Variance analysis"] };
    const out = await confirmCvVersion(userId, versionId, edited);
    expect(out.becameActive).toBe(true);
    await finishJobsFor(userId);
    const [profile] = await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
    expect(profile.confirmedProfile?.technicalSkills).toContain("Variance analysis");
    const analyses = await db.select().from(cvAnalyses).where(eq(cvAnalyses.cvVersionId, versionId));
    expect(analyses).toHaveLength(1);
    expect(analyses[0].report.quality.reason).toBeTruthy();
    await expect(confirmCvVersion(userId, versionId, { summary: 5 })).rejects.toBeInstanceOf(UserFacingError);
  });
});

describe("target role and job description matching", () => {
  it("matches the confirmed profile against a library role and completes stage 1", async () => {
    const res = await createTargetFromRole(userId, "role-financial-analyst");
    targetId = res.targetId;
    expect(res.jobId).toBeTruthy();
    expect((await finishJob(res.jobId!)).status).toBe("succeeded");
    const target = (await getOwnedTarget(userId, targetId))!;
    expect(target.match!.items.length).toBeGreaterThan(5);
    expect(target.match!.items.every((i) => ["matched", "partial", "missing", "not_verifiable"].includes(i.status))).toBe(true);
    expect(target.match!.explanation).toMatch(/Required items count double/);
    const pathway = await getPathwayView(userId, targetId);
    expect(pathway.map((s) => s.status)).toEqual(["passed", "available", "locked", "locked", "locked", "locked"]);
    expect(pathway[2].lockedReason).toMatch(/Foundation assessment/);
  });

  it("extracts requirements from a pasted job description", async () => {
    const jd = "Junior Data Analyst\nWe are looking for an analyst with strong SQL and Excel skills, good communication, and experience with Python and Power BI dashboards. You will prepare weekly reports and work with stakeholders across the business.";
    const res = await createTargetFromJobDescription(otherId, jd);
    const t = (await getOwnedTarget(otherId, res.targetId))!;
    expect(t.title).toBe("Junior Data Analyst");
    expect(t.jobDescriptionId).toBeTruthy();
    expect(res.jobId).toBeNull(); // no confirmed CV yet → nothing to match, and no fabricated score
    expect(t.match).toBeNull();
    await expect(createTargetFromJobDescription(otherId, "too short")).rejects.toThrow(/full job description/);
  });
});

describe("assessment engine", () => {
  let attempt1: string;

  it("refuses to start a locked stage on the server", async () => {
    const pathway = await getPathwayView(userId, targetId);
    await expect(startStageAttempt(userId, pathway[2].assessmentId)).rejects.toThrow(/Pass .*Foundation assessment/);
    await expect(startStageAttempt(userId, pathway[0].assessmentId)).rejects.toThrow(/Stage 1/);
    await expect(startStageAttempt(otherId, pathway[1].assessmentId)).rejects.toThrow(/could not be found/);
  });

  it("generates a validated assessment and does not duplicate generation", async () => {
    const stage = (await getPathwayView(userId, targetId))[1];
    const first = await startStageAttempt(userId, stage.assessmentId);
    const second = await startStageAttempt(userId, stage.assessmentId);
    expect(second).toEqual({ attemptId: first.attemptId, existing: true });
    await finishJobsFor(userId);
    attempt1 = first.attemptId;
    const a = (await getOwnedAttempt(userId, attempt1))!;
    expect(a.status).toBe("ready");
    expect(a.generatedAt).toBeInstanceOf(Date);
    expect(a.blueprint).toHaveLength(stage.questionCount);
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1));
    expect(qs).toHaveLength(stage.questionCount);
    expect(new Set(qs.map((q) => q.fingerprint)).size).toBe(qs.length);
    expect(qs.every((q) => q.promptVersion.startsWith("question-gen@"))).toBe(true);
    // Every requirement of the role is covered.
    expect(new Set(qs.map((q) => q.competency)).size).toBeGreaterThanOrEqual(8);
    const logs = await db.select().from(aiGenerationLogs).where(and(eq(aiGenerationLogs.userId, userId), eq(aiGenerationLogs.task, "question.review")));
    expect(logs.length).toBeGreaterThan(0); // the independent answer-key review ran
  });

  it("never sends answer keys, rubrics or explanations to the client before submission", async () => {
    const before = (await getAttemptForTaking(userId, attempt1))!;
    expect(before.questions).toEqual([]); // nothing at all until the attempt is started
    await beginAttempt(userId, attempt1);
    const view = (await getAttemptForTaking(userId, attempt1))!;
    expect(view.attempt.status).toBe("in_progress");
    expect(view.attempt.deadlineAt!.getTime()).toBeGreaterThan(Date.now());
    const json = JSON.stringify(view.questions);
    expect(view.questions.length).toBeGreaterThan(0);
    expect(json).not.toMatch(/isCorrect|answerKey|explanation|modelAnswer|rubric|tolerance|fingerprint/);
    expect((await getAttemptResult(userId, attempt1))!.questions).toEqual([]);
    expect(await getAttemptForTaking(otherId, attempt1)).toBeNull();
    expect(await getAttemptResult(otherId, attempt1)).toBeNull();
  });

  it("autosaves answers, ignores foreign option ids and blocks other users", async () => {
    const view = (await getAttemptForTaking(userId, attempt1))!;
    const mcq = view.questions.find((q) => q.type === "mcq_single")!;
    await saveAnswer(userId, attempt1, mcq.id, { optionIds: [mcq.options[0].id, "not-an-option"] });
    const again = (await getAttemptForTaking(userId, attempt1))!;
    expect(again.answers[mcq.id]).toEqual({ optionIds: [mcq.options[0].id] }); // survives a refresh
    await expect(saveAnswer(otherId, attempt1, mcq.id, { optionIds: [mcq.options[0].id] })).rejects.toThrow(/could not be found/);
    await expect(saveAnswer(userId, attempt1, "nope", { bool: true })).rejects.toThrow(/not part of this attempt/);
  });

  it("grades a failing submission, keeps the next stage locked and is idempotent", async () => {
    await answerAll(userId, attempt1, false);
    const [a, b] = await Promise.all([submitAttempt(userId, attempt1, "k1"), submitAttempt(userId, attempt1, "k1")]);
    expect([a.duplicate, b.duplicate].filter(Boolean)).toHaveLength(1);
    const again = await submitAttempt(userId, attempt1, "k1");
    expect(again).toEqual({ status: "graded", duplicate: true });
    const results = await db.select().from(assessmentResults).where(eq(assessmentResults.attemptId, attempt1));
    expect(results).toHaveLength(1);
    expect(results[0].score).toBe(0);
    expect(results[0].passed).toBe(false);
    await expect(saveAnswer(userId, attempt1, (await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1)))[0].id, { bool: true })).rejects.toThrow(/no longer accepting/);
    const pathway = await getPathwayView(userId, targetId);
    expect(pathway[1]).toMatchObject({ status: "available", attemptsCount: 1, bestScore: 0 });
    expect(pathway[2].status).toBe("locked");
    const result = (await getAttemptResult(userId, attempt1))!;
    expect(result.questions[0].explanation).toBeTruthy(); // revealed only after grading
  });

  it("gives a retake entirely new questions at no lower difficulty, and unlocks the next stage on a pass", async () => {
    const first = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1));
    const attempt2 = await takeStage(userId, targetId, "foundation", true);
    const second = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt2));
    expect(second).toHaveLength(first.length);
    const firstPrints = new Set(first.map((q) => q.fingerprint));
    expect(second.filter((q) => firstPrints.has(q.fingerprint))).toHaveLength(0);
    expect(new Set(second.map((q) => q.competency))).toEqual(new Set(first.map((q) => q.competency))); // same coverage
    const [a1, a2] = [(await getOwnedAttempt(userId, attempt1))!, (await getOwnedAttempt(userId, attempt2))!];
    expect(a2.attemptNo).toBe(2);
    expect(a2.difficultyTarget).toBeGreaterThanOrEqual(a1.difficultyTarget);
    const [r] = await db.select().from(assessmentResults).where(eq(assessmentResults.attemptId, attempt2));
    expect(r).toMatchObject({ score: 100, passed: true });
    const pathway = await getPathwayView(userId, targetId);
    expect(pathway[1]).toMatchObject({ status: "passed", attemptsCount: 2, bestScore: 100, lastScore: 100 });
    expect(pathway[2].status).toBe("available");
    expect(pathway[3].status).toBe("locked");
    expect(await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.assessmentId, pathway[1].assessmentId))).toHaveLength(2); // history preserved
    const notes = await db.select().from(notifications).where(eq(notifications.userId, userId));
    expect(notes.some((n) => n.type === "stage_unlocked" && n.title.includes("Role-specific skills"))).toBe(true);
    expect(notes.some((n) => n.type === "achievement" && n.title.includes("Foundation Master"))).toBe(true);
  });

  it("reports a retryable failure when the AI provider is unavailable and counts no attempt", async () => {
    const stage = (await getPathwayView(userId, targetId))[2];
    ai.fail = true;
    const { attemptId } = await startStageAttempt(userId, stage.assessmentId);
    await finishJobsFor(userId);
    ai.fail = false;
    const failed = (await getOwnedAttempt(userId, attemptId))!;
    expect(failed.status).toBe("generation_failed");
    expect(failed.error).toMatch(/try again/i);
    expect(await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attemptId))).toHaveLength(0); // no dummy questions
    expect((await getPathwayView(userId, targetId))[2].attemptsCount).toBe(0);
    await retryGeneration(userId, attemptId);
    await finishJobsFor(userId);
    expect((await getOwnedAttempt(userId, attemptId))!.status).toBe("ready");

    // Written answers go through rubric-based AI evaluation.
    await beginAttempt(userId, attemptId);
    await answerAll(userId, attemptId, true);
    const submitted = await submitAttempt(userId, attemptId, "k-role");
    expect(submitted.status).toBe("grading");
    await finishJobsFor(userId);
    const result = (await getAttemptResult(userId, attemptId))!;
    expect(result.result).toMatchObject({ score: 100, passed: true });
    const written = result.questions.find((q) => q.answer?.gradedBy === "ai")!;
    expect(written.answer!.feedback!.criteria!.length).toBeGreaterThanOrEqual(2);
    expect(written.answer!.feedback!.confidence).toBe("high");

    // A disputed mark can be adjusted and the result is recomputed from stored marks.
    await requestAnswerReview(userId, written.answer!.id, "I believe the second criterion was addressed in my answer.");
    await expect(requestAnswerReview(userId, written.answer!.id, "Asking a second time for the same answer.")).rejects.toThrow(/already been requested/);
    await db.update(userAnswers).set({ awardedMarks: 0, gradedBy: "admin", disputeStatus: "adjusted" }).where(eq(userAnswers.id, written.answer!.id));
    await recomputeAttemptResult(attemptId);
    const [after] = await db.select().from(assessmentResults).where(eq(assessmentResults.attemptId, attemptId));
    expect(after.score).toBeLessThan(100);
    const rubric = await db.select().from(gradingRubrics).where(eq(gradingRubrics.questionId, written.id));
    expect(rubric[0].criteria.reduce((s, c) => s + c.points, 0)).toBe(written.maxMarks);
  });

  it("auto-submits when the server-side deadline has passed", async () => {
    const stage = (await getPathwayView(userId, targetId)).find((s) => s.key === "foundation")!;
    const attemptId = await generate(userId, stage.assessmentId);
    await beginAttempt(userId, attemptId);
    const qs = await answerAll(userId, attemptId, true);
    await db.update(assessmentAttempts).set({ deadlineAt: new Date(Date.now() - 60_000) }).where(eq(assessmentAttempts.id, attemptId));
    await expect(saveAnswer(userId, attemptId, qs[0].id, { bool: true })).rejects.toThrow(/Time is up/);
    const a = (await getOwnedAttempt(userId, attemptId))!;
    expect(a.status).toBe("graded");
    expect(a.autoSubmitted).toBe(true);
  });

  it("creates short practice sets that add evidence without unlocking stages", async () => {
    const before = (await getPathwayView(userId, targetId)).map((s) => s.status);
    const { attemptId } = await startPracticeAttempt(userId, targetId, "Financial ratios");
    await finishJobsFor(userId);
    await beginAttempt(userId, attemptId);
    expect((await getOwnedAttempt(userId, attemptId))!.deadlineAt).toBeNull(); // untimed
    await answerAll(userId, attemptId, true);
    await submitAttempt(userId, attemptId, "k-practice");
    await finishJobsFor(userId);
    const scores = await db.select().from(competencyScores).where(eq(competencyScores.attemptId, attemptId));
    expect(scores.map((s) => s.competency)).toEqual(["Financial ratios"]);
    expect((await getPathwayView(userId, targetId)).map((s) => s.status)).toEqual(before);
    await expect(startPracticeAttempt(userId, targetId, "Underwater basket weaving")).rejects.toThrow(/not part of your target role/);
  });
});

describe("readiness, skill gaps and roadmap", () => {
  it("shows pending components as pending and withholds the final score", async () => {
    const r = (await computeReadinessFor(userId, targetId))!;
    const byKey = Object.fromEntries(r.result.components.map((c) => [c.key, c]));
    expect(byKey.foundation).toMatchObject({ score: 100, status: "complete" });
    expect(byKey.applied).toMatchObject({ score: null, status: "pending" });
    expect(byKey.interview.score).toBeNull();
    expect(r.result.overallScore).toBeNull();
    expect(r.result.provisionalScore).toBeGreaterThan(0);
    expect(await computeReadinessFor(otherId, targetId)).toBeNull();
    expect((await db.select().from(readinessReports).where(eq(readinessReports.userId, userId))).length).toBeGreaterThan(2); // snapshots over time
  });

  it("bases the skill matrix on assessment evidence and CV claims separately", async () => {
    const m = (await getSkillMatrix(userId, targetId))!;
    const ratios = m.rows.find((r) => r.name === "Financial ratios")!;
    expect(ratios.assessed).not.toBeNull();
    expect(ratios.evidence.length).toBeGreaterThan(0);
    expect(ratios.cvStatus).toBeTruthy();
    expect(["strength", "developing", "priority"]).toContain(ratios.category);
    expect(await getSkillMatrix(otherId, targetId)).toBeNull();
  });

  it("writes a narrative report and a roadmap that only links verified resources", async () => {
    const report = await generateReadinessReport(userId, targetId);
    expect(report.narrative?.headline).toBeTruthy();
    expect(report.overallScore).toBeNull();
    const { jobId } = await requestRoadmap(userId, targetId, 6);
    expect((await finishJob(jobId)).status).toBe("succeeded");
    const roadmap = (await getActiveRoadmap(userId, targetId))!;
    expect(roadmap.tasks.length).toBeGreaterThanOrEqual(4);
    // The mock deliberately returns one invalid resource id per week; none may survive.
    expect(roadmap.tasks.filter((t) => t.resourceId).every((t) => t.resource?.verified)).toBe(true);
    expect(roadmap.tasks.some((t) => t.resourceId === null)).toBe(true);
    await setTaskStatus(userId, roadmap.tasks[0].id, "done");
    await expect(setTaskStatus(otherId, roadmap.tasks[1].id, "done")).rejects.toThrow(/could not be found/);
    await expect(requestRoadmap(userId, targetId, 99)).rejects.toThrow(/between 1 and 40/);
  });

  it("completes the pathway and only then issues a final readiness score", async () => {
    for (const key of ["applied", "interview", "final"]) await takeStage(userId, targetId, key, true);
    const pathway = await getPathwayView(userId, targetId);
    expect(pathway.every((s) => s.status === "passed")).toBe(true);
    const r = (await computeReadinessFor(userId, targetId))!;
    expect(r.result.components.every((c) => c.status === "complete")).toBe(true);
    expect(r.result.overallScore).not.toBeNull();
    expect(r.result.classification).toBeTruthy();
    const roadmap = (await getActiveRoadmap(userId, targetId))!;
    expect(roadmap.staleReason).toMatch(/New assessment results/); // roadmap reacts to new evidence
  });
});

describe("interview practice", () => {
  it("generates questions for the target role and stores feedback per answer", async () => {
    const sessionId = await startInterviewSession(userId, "behavioral");
    const session = (await getInterviewSession(userId, sessionId))!;
    expect(session.questions.length).toBe(4);
    await expect(answerInterviewQuestion(userId, sessionId, 0, "short", "text")).rejects.toThrow(/at least a couple of sentences/);
    const res = await answerInterviewQuestion(userId, sessionId, 0, "In my internship I noticed a mismatch in supplier statements, investigated the ledger entries, and corrected the posting so the month-end close was accurate.", "text");
    expect(res.score).toBeGreaterThan(0);
    expect(res.feedback.star.applicable).toBe(true);
    expect(res.feedback.improvedAnswer).toContain("[");
    expect(await getInterviewSession(otherId, sessionId)).toBeNull();
    await expect(startInterviewSession(userId, "astrology")).rejects.toThrow(/valid interview type/);
  });
});

describe("data isolation, export and deletion", () => {
  it("never returns another user's records", async () => {
    expect(await getCvDetail(otherId, cvId)).toBeNull();
    expect(await getOwnedVersion(otherId, versionId)).toBeNull();
    expect(await getOwnedTarget(otherId, targetId)).toBeNull();
    await expect(deleteCv(otherId, cvId)).rejects.toThrow(/could not be found/);
    await expect(startPracticeAttempt(otherId, targetId, "Financial ratios")).rejects.toThrow(/Choose a target role/);
    await expect(confirmCvVersion(otherId, versionId, {})).rejects.toThrow(/could not be found/);
  });

  it("exports the account's data without storage keys", async () => {
    const data = await exportAccountData(userId);
    expect(data.cvs).toHaveLength(1);
    expect(data.results.length).toBeGreaterThan(4);
    expect(JSON.stringify(data.cvVersions)).not.toMatch(/storageKey|storageDriver/);
    expect((await exportAccountData(otherId)).results).toHaveLength(0);
  });

  it("deletes the account and everything derived from it", async () => {
    await deleteAccount(userId);
    expect(await db.select().from(users).where(eq(users.id, userId))).toHaveLength(0);
    for (const table of [cvVersions, targetRoles, assessmentAttempts, generatedQuestions, userAnswers, assessmentResults, readinessReports, notifications] as const) {
      expect(await db.select().from(table).where(eq(table.userId, userId))).toHaveLength(0);
    }
    expect(await db.select().from(assessments).where(eq(assessments.userId, userId))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, otherId))).toHaveLength(1);
  });
});
