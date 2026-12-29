import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined }));

import { db } from "@/lib/db";
import {
  aiGenerationLogs,
  assessmentAttempts,
  assessmentStages,
  bankQuestionOptions,
  bankQuestions,
  careerProfiles,
  generatedQuestions,
  jobRoles,
  questionOptions,
  questionCategories,
  userAnswers,
  userTopicPerformance,
} from "@/lib/db/schema";
import { emptyCvProfile } from "@/lib/ai/schemas";
import { seedQuestionBank } from "@/lib/question-bank/seed-bank";
import {
  beginAttempt,
  getAttemptForTaking,
  getAttemptResult,
  getPathwayView,
  saveAnswer,
  startBankPracticeAttempt,
  startStageAttempt,
  submitAttempt,
} from "@/lib/services/assessments";
import {
  deleteBankQuestion,
  findDuplicateGroups,
  getBankStats,
  getQualityReport,
  importQuestions,
  listBankQuestions,
  saveBankQuestion,
  setBankQuestionActive,
} from "@/lib/services/question-bank-admin";
import { getTopicPerformance } from "@/lib/services/question-bank";
import { createTargetFromRole } from "@/lib/services/targets";
import { createUser, finishJob, setupDatabase } from "../helpers/db";

let userId: string;
let otherId: string;
let targetId: string;

const profile = {
  ...emptyCvProfile,
  summary: "Finance graduate",
  technicalSkills: ["Financial reporting", "Budget preparation", "Accounting"],
  tools: ["Microsoft Excel"],
  softSkills: ["Communication"],
  education: [{ institution: "X", degree: "BBA", field: "Finance", startDate: "", endDate: "", details: "" }],
};

type Plan = { right: number; wrongTopic?: string; skip?: number };

/** Answers an attempt using the stored keys (only the server can read them). */
async function answer(uid: string, attemptId: string, plan: Plan) {
  const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attemptId)).orderBy(asc(generatedQuestions.position));
  const opts = await db.select().from(questionOptions).where(inArray(questionOptions.questionId, qs.map((q) => q.id)));
  let right = 0;
  let skipped = 0;
  for (const q of qs) {
    const mine = opts.filter((o) => o.questionId === q.id);
    const correct = mine.find((o) => o.isCorrect)!;
    const wrong = mine.find((o) => !o.isCorrect)!;
    if (plan.skip && skipped < plan.skip) {
      skipped++;
      continue;
    }
    const forceWrong = plan.wrongTopic && q.subcategorySlug === plan.wrongTopic;
    const pickRight = !forceWrong && right < plan.right;
    if (pickRight) right++;
    await saveAnswer(uid, attemptId, q.id, { optionIds: [pickRight ? correct.id : wrong.id] });
  }
  return qs;
}

async function startFoundation(uid = userId) {
  const stage = (await getPathwayView(uid, targetId)).find((s) => s.key === "foundation")!;
  return { stage, ...(await startStageAttempt(uid, stage.assessmentId)) };
}

async function take(uid: string, attemptId: string, plan: Plan) {
  await beginAttempt(uid, attemptId);
  await answer(uid, attemptId, plan);
  return submitAttempt(uid, attemptId, `k-${attemptId}`);
}

const bankIds = async (attemptId: string) => (await db.select({ id: generatedQuestions.bankQuestionId }).from(generatedQuestions).where(eq(generatedQuestions.attemptId, attemptId))).map((r) => r.id!);

beforeAll(async () => {
  await setupDatabase();
  userId = await createUser("Bank Candidate");
  otherId = await createUser("Someone Else");
  await db.insert(careerProfiles).values({ userId, experienceLevel: "Fresh graduate", confirmedProfile: profile, profileConfirmedAt: new Date() });
  await db.insert(careerProfiles).values({ userId: otherId });
  const t = await createTargetFromRole(userId, "role-financial-analyst");
  targetId = t.targetId;
  expect((await finishJob(t.jobId!)).status).toBe("succeeded");
});

describe("seeded question bank", () => {
  it("loads 600 questions, 100 per category, each with exactly one correct of four options", async () => {
    const perCat = await db
      .select({ slug: questionCategories.slug, n: sql<number>`count(*)::int` })
      .from(bankQuestions)
      .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
      .where(eq(bankQuestions.isActive, true))
      .groupBy(questionCategories.slug);
    expect(Object.fromEntries(perCat.map((c) => [c.slug, c.n]))).toEqual({ "excel-office": 100, accounting: 100, finance: 100, hr: 100, marketing: 100, "business-communication": 100 });
    const shape = await db
      .select({ q: bankQuestionOptions.questionId, n: sql<number>`count(*)::int`, ok: sql<number>`sum(case when ${bankQuestionOptions.isCorrect} then 1 else 0 end)::int` })
      .from(bankQuestionOptions)
      .groupBy(bankQuestionOptions.questionId);
    expect(shape).toHaveLength(600);
    expect(shape.every((s) => s.n === 4 && s.ok === 1)).toBe(true);
  });

  it("is idempotent, and never overwrites an administrator's edit", async () => {
    const [q] = await db.select().from(bankQuestions).where(eq(bankQuestions.externalKey, "fin-001"));
    await db.update(bankQuestions).set({ explanation: "Edited by an administrator with a deliberately distinct explanation text.", editedByAdmin: true }).where(eq(bankQuestions.id, q.id));
    const results = await seedQuestionBank(db);
    expect(results.reduce((s, r) => s + r.inserted + r.updated, 0)).toBe(0);
    const [after] = await db.select().from(bankQuestions).where(eq(bankQuestions.id, q.id));
    expect(after.explanation).toContain("Edited by an administrator");
  });

  it("switches the stage templates to database questions", async () => {
    const stages = await db.select().from(assessmentStages).orderBy(asc(assessmentStages.position));
    expect(stages.filter((s) => s.questionSource === "bank")).toHaveLength(6);
    expect(stages.find((s) => s.key === "foundation")).toMatchObject({ questionCount: 15, bankKinds: ["concept", "calculation"] });
  });
});

describe("a bank-based stage attempt", () => {
  let attempt1: string;
  let ids1: string[];

  it("is ready immediately, drawn from the database, and makes no AI call", async () => {
    const before = await db.select({ n: sql<number>`count(*)::int` }).from(aiGenerationLogs).where(inArray(aiGenerationLogs.task, ["question.generate", "question.review", "answer.evaluate"]));
    const { attemptId, stage } = await startFoundation();
    attempt1 = attemptId;
    const a = (await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.id, attempt1)))[0];
    expect(a).toMatchObject({ status: "ready", source: "bank", kind: "stage" });
    expect(a.generatedAt).toBeInstanceOf(Date);
    ids1 = await bankIds(attempt1);
    expect(ids1).toHaveLength(stage.questionCount);
    expect(new Set(ids1).size).toBe(ids1.length);
    const after = await db.select({ n: sql<number>`count(*)::int` }).from(aiGenerationLogs).where(inArray(aiGenerationLogs.task, ["question.generate", "question.review", "answer.evaluate"]));
    expect(after[0].n).toBe(before[0].n);
  });

  it("only uses subjects relevant to the target role and labels questions with its requirements", async () => {
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1));
    const cats = new Set(qs.map((q) => q.categorySlug));
    expect([...cats].every((c) => ["finance", "accounting", "excel-office", "business-communication"].includes(c!))).toBe(true);
    expect(cats.has("hr")).toBe(false);
    expect(cats.has("marketing")).toBe(false);
    expect(qs.every((q) => q.type === "mcq_single" && q.promptVersion === "bank@1")).toBe(true);
    // Foundation uses concept and calculation questions only.
    const bank = await db.select({ id: bankQuestions.id, kind: bankQuestions.kind }).from(bankQuestions).where(inArray(bankQuestions.id, ids1));
    expect(bank.every((b) => b.kind === "concept" || b.kind === "calculation")).toBe(true);
  });

  it("covers several of the role's skills, weighting its essential ones", async () => {
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1));
    expect(new Set(qs.map((q) => q.competency)).size).toBeGreaterThanOrEqual(4);
    expect(qs.some((q) => q.essential)).toBe(true);
  });

  it("never reveals correct answers or explanations before submission", async () => {
    expect((await getAttemptForTaking(userId, attempt1))!.questions).toEqual([]); // not started yet
    await beginAttempt(userId, attempt1);
    const view = (await getAttemptForTaking(userId, attempt1))!;
    expect(view.questions).toHaveLength(15);
    expect(JSON.stringify(view.questions)).not.toMatch(/isCorrect|answerKey|explanation|fingerprint|bankQuestionId/);
    expect((await getAttemptResult(userId, attempt1))!.questions).toEqual([]);
    expect(await getAttemptForTaking(otherId, attempt1)).toBeNull();
  });

  it("shuffles answer options while keeping the correct mapping", async () => {
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1));
    const opts = await db.select().from(questionOptions).where(inArray(questionOptions.questionId, qs.map((q) => q.id)));
    let movedFromBankOrder = 0;
    for (const q of qs) {
      const mine = opts.filter((o) => o.questionId === q.id).sort((a, b) => a.position - b.position);
      expect(mine.filter((o) => o.isCorrect)).toHaveLength(1);
      const [bank] = await db.select({ id: bankQuestions.id }).from(bankQuestions).where(eq(bankQuestions.id, q.bankQuestionId!));
      const original = await db.select().from(bankQuestionOptions).where(eq(bankQuestionOptions.questionId, bank.id)).orderBy(asc(bankQuestionOptions.position));
      expect(mine.map((o) => o.text).sort()).toEqual(original.map((o) => o.text).sort()); // same four options
      expect(mine.find((o) => o.isCorrect)!.text).toBe(original.find((o) => o.isCorrect)!.text); // same right answer
      if (mine.map((o) => o.text).join() !== original.map((o) => o.text).join()) movedFromBankOrder++;
    }
    expect(movedFromBankOrder).toBeGreaterThan(5);
  });

  it("grades on the server, records weak topics, and does not unlock the next stage on a fail", async () => {
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attempt1));
    const weakTopic = qs.map((q) => q.subcategorySlug!).sort((a, b) => qs.filter((q) => q.subcategorySlug === b).length - qs.filter((q) => q.subcategorySlug === a).length)[0];
    await answer(userId, attempt1, { right: 99, wrongTopic: weakTopic, skip: 2 });
    expect((await submitAttempt(userId, attempt1, "k1")).status).toBe("graded"); // objective only: no AI grading step

    const result = (await getAttemptResult(userId, attempt1))!;
    const totalMarks = result.questions.reduce((s, q) => s + q.maxMarks, 0);
    const awarded = result.questions.reduce((s, q) => s + (q.answer?.awardedMarks ?? 0), 0);
    expect(result.result!.score).toBeCloseTo(Math.round((awarded / totalMarks) * 1000) / 10, 1);
    expect(result.counts).toEqual({ total: 15, correct: result.counts!.correct, incorrect: result.counts!.incorrect, unanswered: 2 });
    expect(result.counts!.correct + result.counts!.incorrect + 2).toBe(15);
    expect(result.topics.some((t) => t.subcategorySlug === weakTopic && t.weak)).toBe(true);
    expect(result.topics[0].percent).toBeLessThanOrEqual(result.topics[result.topics.length - 1].percent); // weakest first
    for (const q of result.questions) expect(q.explanation.length).toBeGreaterThan(20); // explanations now shown

    const perf = await getTopicPerformance(userId);
    const row = perf.find((p) => p.subcategorySlug === weakTopic)!;
    expect(row.officialQuestions).toBeGreaterThan(0);
    expect(row.practiceQuestions).toBe(0);

    const pathway = await getPathwayView(userId, targetId);
    const foundation = pathway.find((s) => s.key === "foundation")!;
    if (!result.result!.passed) {
      expect(foundation.status).toBe("available");
      expect(pathway.find((s) => s.key === "role_skills")!.status).toBe("locked");
    }
    expect(foundation.attemptsCount).toBe(1);
  });

  it("gives a retake a fresh combination with no recently seen questions", async () => {
    const { attemptId } = await startFoundation();
    const ids2 = await bankIds(attemptId);
    expect(ids2.filter((id) => ids1.includes(id))).toHaveLength(0);
    await take(userId, attemptId, { right: 0 }); // a deliberate zero
    const { attemptId: third } = await startFoundation();
    const ids3 = await bankIds(third);
    expect(ids3.filter((id) => ids2.includes(id))).toHaveLength(0); // not back-to-back
    expect(ids3.filter((id) => ids1.includes(id)).length).toBeLessThan(ids3.length); // and the bank rotates
    await take(userId, third, { right: 0 });
  });

  it("never lowers the difficulty target after a failure", async () => {
    const rows = await db.select().from(assessmentAttempts).where(and(eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.kind, "stage"))).orderBy(asc(assessmentAttempts.attemptNo));
    for (let i = 1; i < rows.length; i++) expect(rows[i].difficultyTarget).toBeGreaterThanOrEqual(rows[i - 1].difficultyTarget);
  });

  it("passes with strong answers, unlocks the next stage, and keeps all history", async () => {
    const { attemptId } = await startFoundation();
    await take(userId, attemptId, { right: 99 });
    const r = (await getAttemptResult(userId, attemptId))!;
    expect(r.result).toMatchObject({ score: 100, passed: true });
    const pathway = await getPathwayView(userId, targetId);
    expect(pathway.find((s) => s.key === "foundation")).toMatchObject({ status: "passed", attemptsCount: 4, bestScore: 100 });
    expect(pathway.find((s) => s.key === "role_skills")!.status).toBe("available");
    expect(await db.select().from(assessmentAttempts).where(and(eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.kind, "stage")))).toHaveLength(4);
  });

  it("makes no paid AI request for any of these attempts", async () => {
    const calls = await db.select({ task: aiGenerationLogs.task }).from(aiGenerationLogs).where(eq(aiGenerationLogs.userId, userId));
    const tasks = new Set(calls.map((c) => c.task));
    for (const t of ["question.generate", "question.review", "answer.evaluate"]) expect(tasks.has(t)).toBe(false);
  });

  it("serves the second stage from the bank too (role-specific knowledge)", async () => {
    const stage = (await getPathwayView(userId, targetId)).find((s) => s.key === "role_skills")!;
    const { attemptId } = await startStageAttempt(userId, stage.assessmentId);
    const a = (await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.id, attemptId)))[0];
    expect(a).toMatchObject({ status: "ready", source: "bank" });
    expect(await bankIds(attemptId)).toHaveLength(15);
  });
});

describe("practice center", () => {
  it("builds a category practice set to the chosen level and size, kept apart from official results", async () => {
    const before = await getTopicPerformance(userId);
    const official = before.reduce((s, r) => s + r.officialQuestions, 0);
    const r = await startBankPracticeAttempt(userId, { mode: "category", categorySlug: "excel-office", levels: [1], count: 8, timed: true });
    const a = (await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.id, r.attemptId)))[0];
    expect(a).toMatchObject({ kind: "practice", source: "bank", status: "ready" });
    expect(a.timeLimitMinutes).toBeGreaterThan(0);
    expect(a.assessmentId).toBeNull();
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, r.attemptId));
    expect(qs).toHaveLength(8);
    expect(qs.every((q) => q.categorySlug === "excel-office" && q.difficulty === 1)).toBe(true);

    await take(userId, r.attemptId, { right: 5 });
    const after = await getTopicPerformance(userId);
    expect(after.reduce((s, x) => s + x.officialQuestions, 0)).toBe(official); // official totals untouched
    expect(after.reduce((s, x) => s + x.practiceQuestions, 0)).toBe(8);
    const pathway = await getPathwayView(userId, targetId);
    expect(pathway.find((s) => s.key === "applied")!.status).toBe("locked"); // practice never unlocks stages
  });

  it("supports untimed topic practice and weak-area practice", async () => {
    const topic = await startBankPracticeAttempt(userId, { mode: "subcategory", subcategorySlug: "fin-ratios", levels: [], count: 5, timed: false });
    const a = (await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.id, topic.attemptId)))[0];
    expect(a.timeLimitMinutes).toBeNull();
    const qs = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, topic.attemptId));
    expect(qs.every((q) => q.subcategorySlug === "fin-ratios")).toBe(true);
    await take(userId, topic.attemptId, { right: 0 }); // fail on purpose: creates a weak topic
    await db.update(userTopicPerformance).set({ practiceQuestions: 6, practiceCorrect: 1 }).where(and(eq(userTopicPerformance.userId, userId), eq(userTopicPerformance.subcategorySlug, "fin-ratios")));
    const weak = await startBankPracticeAttempt(userId, { mode: "weak", levels: [], count: 6, timed: false });
    const wq = await db.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, weak.attemptId));
    expect(wq.length).toBeGreaterThanOrEqual(3);
    expect(wq.some((q) => q.subcategorySlug === "fin-ratios")).toBe(true);
  });

  it("rejects selections the bank cannot serve", async () => {
    await expect(startBankPracticeAttempt(userId, { mode: "category", categorySlug: "astrology", levels: [], count: 10, timed: false })).rejects.toThrow(/category/);
    await expect(startBankPracticeAttempt(userId, { mode: "subcategory", subcategorySlug: "nope", levels: [], count: 10, timed: false })).rejects.toThrow(/topic/);
  });
});

describe("roles the bank does not cover", () => {
  it("explains the gap honestly instead of showing unrelated questions", async () => {
    const dev = await createUser("Dev Candidate");
    await db.insert(careerProfiles).values({ userId: dev, confirmedProfile: { ...profile, technicalSkills: ["JavaScript"], tools: ["React"] }, profileConfirmedAt: new Date() });
    const t = await createTargetFromRole(dev, "role-frontend-developer");
    await finishJob(t.jobId!);
    const stage = (await getPathwayView(dev, t.targetId)).find((s) => s.key === "foundation")!;
    await expect(startStageAttempt(dev, stage.assessmentId)).rejects.toThrow(/question bank does not cover/);
  });
});

describe("isolation", () => {
  it("keeps one user's attempts, topic data and results away from another", async () => {
    expect(await getTopicPerformance(otherId)).toEqual([]);
    const [any] = await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.userId, userId)).limit(1);
    expect(await getAttemptResult(otherId, any.id)).toBeNull();
    await expect(saveAnswer(otherId, any.id, "x", {})).rejects.toThrow(/could not be found/);
  });
});

describe("administration of the bank", () => {
  const form = {
    categorySlug: "finance",
    subcategorySlug: "fin-ratios",
    text: "A company reports net income of 90 and average total assets of 900. What is its return on assets?",
    context: "",
    kind: "calculation",
    difficulty: 1,
    options: ["10%", "1%", "100%", "0.1%"],
    correct: 0,
    explanation: "Return on assets is net income divided by average total assets: 90 / 900 = 10%.",
    skills: ["roa"],
    roleSlugs: ["financial-analyst"],
    isActive: true,
  };

  it("creates, edits, deactivates and (only when unused) deletes questions", async () => {
    const created = await saveBankQuestion(userId, form);
    const listed = await listBankQuestions({ q: "return on assets", status: "all" });
    expect(listed.rows.some((r) => r.id === created.id && r.source === "admin")).toBe(true);
    await saveBankQuestion(userId, { ...form, id: created.id, explanation: "ROA is net income over average total assets, so 90 divided by 900 gives 10 percent." });
    const [row] = await db.select().from(bankQuestions).where(eq(bankQuestions.id, created.id));
    expect(row.editedByAdmin).toBe(true);
    await setBankQuestionActive(userId, created.id, false);
    expect((await listBankQuestions({ q: "return on assets", status: "active" })).rows.some((r) => r.id === created.id)).toBe(false);
    await deleteBankQuestion(userId, created.id); // never served → may be deleted
    expect((await db.select().from(bankQuestions).where(eq(bankQuestions.id, created.id)))).toHaveLength(0);
  });

  it("refuses to delete a question that has been shown to users", async () => {
    const [served] = await db.select().from(bankQuestions).where(sql`${bankQuestions.timesServed} > 0`).limit(1);
    await expect(deleteBankQuestion(userId, served.id)).rejects.toThrow(/Deactivate/);
  });

  it("rejects malformed and duplicate questions with clear reasons", async () => {
    await expect(saveBankQuestion(userId, { ...form, options: ["10%", "10%", "100%", "0.1%"] })).rejects.toThrow(/distinct/);
    const [existing] = await db.select().from(bankQuestions).where(eq(bankQuestions.externalKey, "fin-010"));
    await expect(saveBankQuestion(userId, { ...form, text: existing.text })).rejects.toThrow(/duplicate/);
    await expect(saveBankQuestion(userId, { ...form, correct: 7 })).rejects.toThrow();
  });

  it("validates bulk imports (JSON and CSV), and commits only valid rows", async () => {
    const good = { category: "hr", subcategory: "hr-recruitment", difficulty: "beginner", kind: "concept", question: "Which document lists the duties and responsibilities of a vacant position?", options: ["Job description", "Offer letter", "Exit interview form", "Payslip"], correct: "A", explanation: "A job description sets out the purpose, duties and reporting line of a role, and guides advertising and selection.", skills: "job-description", roles: "hr-officer" };
    const bad = { ...good, question: "Short?", options: ["a", "a", "b", "c"], correct: 9 };
    const json = JSON.stringify([good, bad]);
    const dry = await importQuestions(userId, { format: "json", content: json, dryRun: true });
    expect(dry.summary).toMatchObject({ total: 2, valid: 1, invalid: 1, inserted: 0, dryRun: true });
    expect(dry.rows[1].errors.join(" | ")).toMatch(/correct/);
    const [{ before }] = await db.select({ before: sql<number>`count(*)::int` }).from(bankQuestions);
    const real = await importQuestions(userId, { format: "json", content: json, dryRun: false });
    expect(real.summary.inserted).toBe(1);
    const [{ after }] = await db.select({ after: sql<number>`count(*)::int` }).from(bankQuestions);
    expect(after).toBe(before + 1);
    // Importing the same question again is caught as a duplicate.
    const again = await importQuestions(userId, { format: "json", content: JSON.stringify([good]), dryRun: true });
    expect(again.rows[0].errors.join()).toMatch(/duplicate/);

    const csv = [
      "category,subcategory,difficulty,kind,question,option_a,option_b,option_c,option_d,correct,explanation,skills,roles",
      '"marketing","mkt-research","intermediate","concept","Which research method collects new data directly from respondents for a specific question?","Primary research","Secondary research","Desk review","Historical sales analysis","A","Primary research gathers first-hand data for the question at hand, while secondary research reuses existing sources.","primary-research;surveys","marketing-executive"',
    ].join("\n");
    const csvRun = await importQuestions(userId, { format: "csv", content: csv, dryRun: false });
    expect(csvRun.summary).toMatchObject({ valid: 1, inserted: 1 });
    await expect(importQuestions(userId, { format: "json", content: "{not json", dryRun: true })).rejects.toThrow(/parsed/);
  });

  it("reports statistics, duplicates and quality flags from real data", async () => {
    const stats = await getBankStats();
    expect(stats.active).toBeGreaterThanOrEqual(602);
    expect(stats.perCategory.find((c) => c.slug === "finance")!.active).toBe(100);
    expect(stats.served).toBeGreaterThan(0);
    expect(stats.roleCoverage.length).toBe((await db.select().from(jobRoles).where(eq(jobRoles.isActive, true))).length);
    const dupes = await findDuplicateGroups();
    expect(dupes.pairs.some((p) => p.exact)).toBe(false);
    const quality = await getQualityReport();
    expect(quality.checked).toBeGreaterThanOrEqual(602);
  });
});
