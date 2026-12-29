import "server-only";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  assessmentAttempts,
  assessmentResults,
  assessments,
  assessmentStages,
  careerProfiles,
  competencyScores,
  generatedQuestions,
  gradingRubrics,
  industries,
  jobRoles,
  learningRoadmaps,
  questionOptions,
  roadmapTasks,
  userAnswers,
  type AnswerKey,
  type AnswerValue,
  type BlueprintSlot,
  type PracticeScope,
  type QuestionMix,
  type StageKey,
} from "@/lib/db/schema";
import { embeddingsAvailable, evaluateWrittenAnswers, generateQuestionBatch, QUESTION_PROMPT_VERSION, reviewQuestionBatch, semanticMaxSimilarity } from "@/lib/ai/assessment";
import { checkDuplicate, fingerprint } from "@/lib/ai/duplicate-detection";
import { AiUnavailableError } from "@/lib/ai/provider";
import { reconcileWithReview, validateQuestion } from "@/lib/ai/question-validation";
import { normalizeText } from "@/lib/ai/sanitize";
import { isObjective, type GeneratedQuestion, type QuestionType } from "@/lib/ai/schemas";
import { profileDigest, UserFacingError } from "@/lib/cv/extract";
import { enqueueJob } from "@/lib/jobs";
import { consumeLimit } from "@/lib/limits";
import { buildBlueprint } from "@/lib/scoring/adaptive";
import { computeAttemptOutcome, gradeObjective, sumRubricAwards, type GradedItem, type ObjectiveQuestion } from "@/lib/scoring/grading";
import { canStartStage } from "@/lib/scoring/progression";
import { getSetting } from "@/lib/settings";
import { evaluateAchievements, logError, notify } from "./platform";
import { getCompetencyHistory, theoryVsApplied } from "./performance";
import { insertAttemptQuestions, loadTaxonomy, practiceLinkForRequirement, recordAttemptTopics, selectForPractice, selectForStage, type PracticeInput } from "./question-bank";
import { snapshotReadiness } from "./readiness";
import { ensurePathway, getActiveTarget, getOwnedTarget, getRequirementsForTarget, syncPathway } from "./targets";

type Progress = (stage: string, pct: number) => Promise<void>;
type Attempt = typeof assessmentAttempts.$inferSelect;

const SUBMIT_GRACE_MS = 15_000;
const PRACTICE_MIX: QuestionMix = { mcq_single: 2, mcq_multi: 1, true_false: 1, short_answer: 1 };

/* ───────────────────────────── Pathway view ───────────────────────────── */

export async function getPathwayView(userId: string, targetId: string) {
  const { pathway } = await syncPathway(userId, targetId);
  const rows = await db
    .select({ a: assessments, stage: assessmentStages })
    .from(assessments)
    .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(eq(assessments.pathwayId, pathway.id))
    .orderBy(asc(assessments.position));
  const open = await db
    .select({ id: assessmentAttempts.id, assessmentId: assessmentAttempts.assessmentId, status: assessmentAttempts.status, error: assessmentAttempts.error })
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.targetId, targetId), eq(assessmentAttempts.kind, "stage"), inArray(assessmentAttempts.status, ["generating", "ready", "in_progress", "grading"])));
  const blocker = rows.find((r) => r.a.passedAt === null);
  return rows.map((r) => ({
    assessmentId: r.a.id,
    key: r.a.stageKey,
    position: r.a.position,
    title: r.stage.title,
    description: r.stage.description,
    objectives: r.stage.objectives,
    passingScore: r.stage.passingScore,
    minEssentialScore: r.stage.minEssentialScore,
    questionCount: r.stage.questionCount,
    timeLimitMinutes: r.stage.timeLimitMinutes,
    status: r.a.status,
    bestScore: r.a.bestScore,
    lastScore: r.a.lastScore,
    attemptsCount: r.a.attemptsCount,
    passedAt: r.a.passedAt,
    lockedReason: r.a.status === "locked" && blocker ? `Pass “${blocker.stage.title}” (stage ${blocker.a.position}) to unlock this stage.` : null,
    openAttempt: open.find((o) => o.assessmentId === r.a.id) ?? null,
  }));
}

/* ───────────────────────────── Starting an attempt ───────────────────────────── */

export async function startStageAttempt(userId: string, assessmentId: string) {
  const [row] = await db
    .select({ a: assessments, stage: assessmentStages, targetId: sql<string>`(select target_id from assessment_pathways where id = ${assessments.pathwayId})` })
    .from(assessments)
    .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(and(eq(assessments.id, assessmentId), eq(assessments.userId, userId)));
  if (!row) throw new UserFacingError("That assessment could not be found.");
  if (row.stage.key === "profile_review") throw new UserFacingError("Stage 1 is completed by confirming your CV profile and target role, not by an assessment.");

  // Server-side progression check, from database state only.
  await syncPathway(userId, row.targetId);
  const siblings = await db
    .select({ position: assessments.position, passedAt: assessments.passedAt, title: assessmentStages.title })
    .from(assessments)
    .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(eq(assessments.pathwayId, row.a.pathwayId));
  const gate = canStartStage(siblings.map((s) => ({ position: s.position, title: s.title, passed: s.passedAt !== null })), row.a.position);
  if (!gate.allowed) throw new UserFacingError(gate.reason ?? "This stage is locked.");

  // One open attempt per stage: return it instead of generating twice.
  const [open] = await db
    .select()
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.assessmentId, assessmentId), inArray(assessmentAttempts.status, ["generating", "ready", "in_progress", "grading"])));
  if (open) return { attemptId: open.id, existing: true };

  // Database-driven stages pick stored questions on the server: no AI call, no job, ready immediately.
  if (row.stage.questionSource === "bank") return startBankStageAttempt(userId, assessmentId, row.stage, row.targetId);

  const limits = await getSetting("usageLimits");
  await consumeLimit(userId, "generation", limits.generationsPerDay, undefined, "You have reached today's limit for new assessments. Please come back tomorrow.");

  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(assessmentAttempts).where(eq(assessmentAttempts.assessmentId, assessmentId));
  const [attempt] = await db
    .insert(assessmentAttempts)
    .values({
      userId,
      targetId: row.targetId,
      assessmentId,
      kind: "stage",
      attemptNo: n + 1,
      status: "generating",
      timeLimitMinutes: row.stage.timeLimitMinutes,
      passingScore: row.stage.passingScore,
      minEssentialScore: row.stage.minEssentialScore,
    })
    .returning({ id: assessmentAttempts.id });
  await enqueueJob({ userId, type: "attempt.generate", payload: { attemptId: attempt.id }, dedupeKey: `attempt.generate:${attempt.id}` });
  return { attemptId: attempt.id, existing: false };
}

const isUniqueViolation = (e: unknown) => (e as { code?: string; cause?: { code?: string } })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505";

async function startBankStageAttempt(userId: string, assessmentId: string, stage: typeof assessmentStages.$inferSelect, targetId: string) {
  const target = await getOwnedTarget(userId, targetId);
  if (!target) throw new UserFacingError("The target role for this assessment no longer exists.");
  const requirements = (await getRequirementsForTarget(target)).filter((r) => r.kind === "skill" || r.kind === "tool");
  const [profile] = await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
  const history = await getCompetencyHistory(userId, targetId);
  const balance = await theoryVsApplied(userId, targetId);
  const [prev] = await db
    .select({ d: sql<number | null>`max(${assessmentAttempts.difficultyTarget})` })
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.assessmentId, assessmentId), eq(assessmentAttempts.status, "graded")));
  const cv = profile?.confirmedProfile;
  const cvSkills = cv ? [...cv.technicalSkills, ...cv.tools, ...cv.softSkills, ...cv.certifications.map((c) => c.name), ...cv.experience.map((e) => e.title), ...cv.education.map((e) => e.field).filter(Boolean)] : [];
  const sel = await selectForStage({
    userId,
    targetRoleId: target.jobRoleId,
    requirements: requirements.map((r) => ({ name: r.name, essential: r.essential })),
    questionCount: stage.questionCount,
    baseDifficulty: stage.baseDifficulty,
    kinds: stage.bankKinds,
    history,
    experienceLevel: profile?.experienceLevel ?? null,
    previousDifficultyTarget: prev?.d ?? null,
    theoryPercent: balance.theoryPercent,
    appliedPercent: balance.appliedPercent,
    match: target.match,
    cvSkills,
    includePeopleSkills: stage.key === "interview" || stage.key === "applied" || stage.key === "final",
  });
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(assessmentAttempts).where(eq(assessmentAttempts.assessmentId, assessmentId));
  try {
    const attemptId = await db.transaction(async (tx) => {
      const [attempt] = await tx
        .insert(assessmentAttempts)
        .values({
          userId,
          targetId,
          assessmentId,
          kind: "stage",
          source: "bank",
          attemptNo: n + 1,
          status: "ready",
          difficultyTarget: sel.difficultyTarget,
          blueprint: sel.blueprint,
          generatedAt: new Date(),
          timeLimitMinutes: stage.timeLimitMinutes,
          passingScore: stage.passingScore,
          minEssentialScore: stage.minEssentialScore,
        })
        .returning({ id: assessmentAttempts.id });
      await insertAttemptQuestions(tx, { attemptId: attempt.id, userId, targetId, questions: sel.questions });
      return attempt.id;
    });
    return { attemptId, existing: false, coverage: sel.coverage };
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const [open] = await db.select().from(assessmentAttempts).where(and(eq(assessmentAttempts.assessmentId, assessmentId), inArray(assessmentAttempts.status, ["generating", "ready", "in_progress", "grading"])));
    if (open) return { attemptId: open.id, existing: true, coverage: null };
    throw e;
  }
}

/** Practice from the question bank: any category, topic and level mix, with no AI call. Never counts toward stage progression. */
export async function startBankPracticeAttempt(userId: string, scope: PracticeScope, labelOverride?: string) {
  const target = await getActiveTarget(userId);
  if (!target) throw new UserFacingError("Choose a target role first, so practice results can be attributed to it.");
  const requirements = (await getRequirementsForTarget(target)).filter((r) => r.kind === "skill" || r.kind === "tool");
  const input: PracticeInput = { userId, targetRoleId: target.jobRoleId, requirements: requirements.map((r) => ({ name: r.name, essential: r.essential })), scope };
  const sel = await selectForPractice(input);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.kind, "practice"), eq(assessmentAttempts.targetId, target.id)));
  const attemptId = await db.transaction(async (tx) => {
    const [attempt] = await tx
      .insert(assessmentAttempts)
      .values({
        userId,
        targetId: target.id,
        kind: "practice",
        source: "bank",
        practiceCompetency: labelOverride ?? sel.label,
        practiceScope: sel.scope,
        attemptNo: n + 1,
        status: "ready",
        blueprint: sel.questions.map((q, i) => ({ slot: i, competency: q.competency, type: "mcq_single" as const, difficulty: q.difficulty, marks: q.marks, essential: false })),
        generatedAt: new Date(),
        timeLimitMinutes: sel.timeLimitMinutes,
        passingScore: 70,
        minEssentialScore: 0,
      })
      .returning({ id: assessmentAttempts.id });
    await insertAttemptQuestions(tx, { attemptId: attempt.id, userId, targetId: target.id, questions: sel.questions });
    return attempt.id;
  });
  return { attemptId, existing: false, note: sel.note, shortBy: sel.shortBy };
}

export async function startPracticeAttempt(userId: string, targetId: string, competency: string) {
  const target = await getOwnedTarget(userId, targetId);
  if (!target) throw new UserFacingError("Choose a target role first.");
  const reqs = await getRequirementsForTarget(target);
  const req = reqs.find((r) => r.name === competency);
  if (!req) throw new UserFacingError("That competency is not part of your target role.");
  // Prefer stored questions whenever the bank covers this competency.
  const topic = await practiceLinkForRequirement(competency);
  if (topic) {
    const scope: PracticeScope = topic.subcategorySlug ? { mode: "subcategory", subcategorySlug: topic.subcategorySlug, levels: [], count: 10, timed: false } : { mode: "category", categorySlug: topic.categorySlug, levels: [], count: 10, timed: false };
    return startBankPracticeAttempt(userId, scope, competency);
  }
  const [open] = await db
    .select()
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.kind, "practice"), eq(assessmentAttempts.practiceCompetency, competency), eq(assessmentAttempts.targetId, targetId), inArray(assessmentAttempts.status, ["generating", "ready", "in_progress", "grading"])));
  if (open) return { attemptId: open.id, existing: true };
  const limits = await getSetting("usageLimits");
  await consumeLimit(userId, "generation", limits.generationsPerDay, undefined, "You have reached today's limit for new assessments. Please come back tomorrow.");
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(assessmentAttempts)
    .where(and(eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.kind, "practice"), eq(assessmentAttempts.practiceCompetency, competency), eq(assessmentAttempts.targetId, targetId)));
  const [attempt] = await db
    .insert(assessmentAttempts)
    .values({ userId, targetId, kind: "practice", practiceCompetency: competency, attemptNo: n + 1, status: "generating", timeLimitMinutes: null, passingScore: 70, minEssentialScore: 0 })
    .returning({ id: assessmentAttempts.id });
  await enqueueJob({ userId, type: "attempt.generate", payload: { attemptId: attempt.id }, dedupeKey: `attempt.generate:${attempt.id}` });
  return { attemptId: attempt.id, existing: false };
}

export async function retryGeneration(userId: string, attemptId: string) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt) throw new UserFacingError("That attempt could not be found.");
  if (attempt.status !== "generation_failed" && attempt.status !== "generating") throw new UserFacingError("This attempt does not need to be regenerated.");
  await db.update(assessmentAttempts).set({ status: "generating", error: null }).where(eq(assessmentAttempts.id, attemptId));
  return enqueueJob({ userId, type: "attempt.generate", payload: { attemptId }, dedupeKey: `attempt.generate:${attemptId}` });
}

export async function getOwnedAttempt(userId: string, attemptId: string): Promise<Attempt | null> {
  const [a] = await db.select().from(assessmentAttempts).where(and(eq(assessmentAttempts.id, attemptId), eq(assessmentAttempts.userId, userId)));
  return a ?? null;
}

/* ───────────────────────────── Generation (AI-written stages) ───────────────────────────── */

export { getCompetencyHistory } from "./performance";

/** Code, not the model, owns competency, difficulty and marks. Rubric points are rescaled to the slot's marks. */
function conformToSlot(q: GeneratedQuestion, slot: BlueprintSlot): GeneratedQuestion {
  const out: GeneratedQuestion = { ...q, competency: slot.competency, difficulty: slot.difficulty, maxMarks: slot.marks };
  if (!isObjective(q.type) && q.rubric.length > 0) {
    const total = q.rubric.reduce((s, r) => s + r.points, 0);
    if (total > 0 && Math.abs(total - slot.marks) > 0.01) {
      const scaled = q.rubric.map((r) => ({ ...r, points: Math.max(0.5, Math.round((r.points / total) * slot.marks * 2) / 2) }));
      const drift = slot.marks - scaled.reduce((s, r) => s + r.points, 0);
      scaled[scaled.length - 1].points = Math.max(0.5, Math.round((scaled[scaled.length - 1].points + drift) * 2) / 2);
      out.rubric = scaled;
    }
  }
  if (q.type !== "mcq_single" && q.type !== "mcq_multi") out.options = [];
  return out;
}

export async function runAttemptGeneration(userId: string, attemptId: string, progress: Progress) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt) throw new UserFacingError("That attempt could not be found.");
  if (attempt.status !== "generating") return; // already generated (duplicate job)

  const fail = async (message: string, cause?: unknown): Promise<never> => {
    await db.update(assessmentAttempts).set({ status: "generation_failed", error: message }).where(eq(assessmentAttempts.id, attemptId));
    throw cause instanceof AiUnavailableError ? cause : new UserFacingError(message);
  };

  try {
    await progress("Reading your profile and role requirements", 8);
    const target = await getOwnedTarget(userId, attempt.targetId);
    if (!target) return await fail("The target role for this assessment no longer exists.");
    const requirements = (await getRequirementsForTarget(target)).filter((r) => r.kind === "skill" || r.kind === "tool");
    const [profile] = await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
    const rules = await getSetting("generationRules");

    let stage: { title: string; objectives: string[]; questionCount: number; questionMix: QuestionMix; baseDifficulty: number };
    let competencies: { name: string; essential: boolean }[];
    let previousDifficultyTarget: number | null = null;
    if (attempt.kind === "practice") {
      const req = requirements.find((r) => r.name === attempt.practiceCompetency);
      if (!req) return await fail("That competency is no longer part of your target role.");
      stage = { title: `Practice: ${req.name}`, objectives: [`Strengthen ${req.name} with focused practice`], questionCount: rules.practiceQuestionCount, questionMix: PRACTICE_MIX, baseDifficulty: 2 };
      competencies = [{ name: req.name, essential: false }];
    } else {
      const [st] = await db
        .select({ stage: assessmentStages })
        .from(assessments)
        .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
        .where(eq(assessments.id, attempt.assessmentId!));
      stage = st.stage;
      competencies = requirements.slice(0, 10).map((r) => ({ name: r.name, essential: r.essential }));
      if (competencies.length === 0) return await fail("This role has no assessable requirements configured.");
      const [prev] = await db
        .select({ d: sql<number | null>`max(${assessmentAttempts.difficultyTarget})` })
        .from(assessmentAttempts)
        .where(and(eq(assessmentAttempts.assessmentId, attempt.assessmentId!), eq(assessmentAttempts.status, "graded")));
      previousDifficultyTarget = prev?.d ?? null;
    }

    const history = await getCompetencyHistory(userId, attempt.targetId);
    const balance = await theoryVsApplied(userId, attempt.targetId);
    let technicalRole = false;
    if (target.jobRoleId) {
      const [r] = await db.select({ slug: industries.slug, title: jobRoles.title }).from(jobRoles).innerJoin(industries, eq(industries.id, jobRoles.industryId)).where(eq(jobRoles.id, target.jobRoleId));
      technicalRole = r?.slug === "technology" && /developer|engineer/i.test(r.title);
    }

    const { slots, difficultyTarget } = buildBlueprint({
      questionCount: stage.questionCount,
      questionMix: stage.questionMix,
      baseDifficulty: stage.baseDifficulty,
      competencies,
      history,
      experienceLevel: profile?.experienceLevel,
      previousDifficultyTarget,
      technicalRole,
      ...balance,
    });
    if (slots.length === 0) return await fail("This stage has no questions configured. An administrator needs to set its question mix.");
    await db.update(assessmentAttempts).set({ blueprint: slots, difficultyTarget }).where(eq(assessmentAttempts.id, attemptId));

    // History for duplicate detection and recent-question exclusion.
    const recent = await db
      .select({ text: generatedQuestions.text, fingerprint: generatedQuestions.fingerprint })
      .from(generatedQuestions)
      .where(and(eq(generatedQuestions.userId, userId), eq(generatedQuestions.targetId, attempt.targetId)))
      .orderBy(desc(generatedQuestions.createdAt))
      .limit(rules.recentQuestionWindow);
    const allFingerprints = new Set(
      (await db.select({ f: generatedQuestions.fingerprint }).from(generatedQuestions).where(eq(generatedQuestions.userId, userId))).map((r) => r.f),
    );
    const priorTexts = recent.map((r) => r.text);

    const accepted = new Map<number, GeneratedQuestion>();
    const rejections: string[] = [];
    let lastError: unknown = null;
    const MAX_ROUNDS = 3;

    for (let round = 0; round < MAX_ROUNDS && accepted.size < slots.length; round++) {
      const pending = slots.filter((s) => !accepted.has(s.slot));
      await progress(round === 0 ? `Writing ${pending.length} new questions` : `Replacing ${pending.length} question${pending.length === 1 ? "" : "s"} that did not pass validation`, 15 + round * 22);
      let batch: GeneratedQuestion[];
      try {
        batch = await generateQuestionBatch({
          roleTitle: target.title,
          requirements: requirements.map((r) => ({ name: r.name, essential: r.essential, kind: r.kind })),
          stageTitle: stage.title,
          stageObjectives: stage.objectives,
          experienceLevel: profile?.experienceLevel ?? null,
          language: profile?.language ?? "English",
          profileDigest: profileDigest(profile?.confirmedProfile),
          slots: pending.map((s) => ({ slot: s.slot, competency: s.competency, type: s.type, difficulty: s.difficulty, marks: s.marks })),
          avoid: [...priorTexts.slice(0, 40), ...[...accepted.values()].map((q) => q.text)],
          userId,
        });
      } catch (e) {
        lastError = e;
        break;
      }

      // 1. Structural validation + duplicate detection.
      const candidates: GeneratedQuestion[] = [];
      const seenSlots = new Set<number>();
      for (const raw of batch) {
        const slot = pending.find((s) => s.slot === raw.slot);
        if (!slot || seenSlots.has(raw.slot)) continue;
        const q = conformToSlot(raw, slot);
        const issues = validateQuestion(q, slot);
        if (issues.length) {
          rejections.push(`slot ${slot.slot}: ${issues[0]}`);
          continue;
        }
        const others = [...priorTexts, ...[...accepted.values()].map((a) => a.text), ...candidates.map((c) => c.text)];
        const dupe = checkDuplicate(q.text, others, allFingerprints, rules.similarityThreshold);
        if (dupe.duplicate) {
          rejections.push(`slot ${slot.slot}: ${dupe.reason === "exact" ? "exact duplicate of an earlier question" : `too similar to an earlier question (${dupe.score.toFixed(2)})`}`);
          continue;
        }
        seenSlots.add(raw.slot);
        candidates.push(q);
      }

      // 2. Optional embedding-based semantic check.
      let survivors = candidates;
      if (survivors.length && priorTexts.length && embeddingsAvailable()) {
        const sims = await semanticMaxSimilarity(survivors.map((c) => c.text), priorTexts.slice(0, 80));
        if (sims) {
          survivors = survivors.filter((c, i) => {
            if (sims[i] >= 0.9) {
              rejections.push(`slot ${c.slot}: semantically equivalent to an earlier question`);
              return false;
            }
            return true;
          });
        }
      }

      // 3. Independent review: a second pass solves each question without the key.
      if (survivors.length && rules.independentReview) {
        await progress("Independently checking answer keys and clarity", 28 + round * 22);
        try {
          const reviews = await reviewQuestionBatch(survivors, userId);
          survivors = survivors.filter((c) => {
            const problem = reconcileWithReview(c, reviews.find((r) => r.slot === c.slot));
            if (problem) rejections.push(`slot ${c.slot}: ${problem}`);
            return !problem;
          });
        } catch (e) {
          lastError = e;
          break; // never accept unreviewed questions when review is required
        }
      }
      for (const q of survivors) accepted.set(q.slot, q);
    }

    const needed = Math.max(1, Math.ceil(slots.length * rules.minAcceptedRatio));
    if (accepted.size < needed) {
      if (rejections.length) await logError("question-generation", new Error("Insufficient valid questions"), { attemptId, accepted: accepted.size, needed, rejections: rejections.slice(0, 12) });
      return await fail(
        lastError instanceof AiUnavailableError
          ? lastError.userMessage
          : "The AI could not produce enough valid, non-repeating questions for this assessment. No attempt has been counted — please try again.",
        lastError,
      );
    }

    await progress("Saving your assessment securely", 92);
    const finalQuestions = slots.filter((s) => accepted.has(s.slot)).map((s) => ({ slot: s, q: accepted.get(s.slot)! }));
    await db.transaction(async (tx) => {
      // Guard against a concurrent duplicate job having already stored questions.
      const [state] = await tx.select({ status: assessmentAttempts.status }).from(assessmentAttempts).where(eq(assessmentAttempts.id, attemptId));
      if (state?.status !== "generating") return;
      for (let i = 0; i < finalQuestions.length; i++) {
        const { slot, q } = finalQuestions[i];
        const answerKey: AnswerKey =
          q.type === "mcq_single" || q.type === "mcq_multi"
            ? { kind: "options" }
            : q.type === "true_false"
              ? { kind: "boolean", value: q.correctBoolean }
              : q.type === "numerical"
                ? { kind: "numeric", value: q.numericAnswer, tolerance: q.numericTolerance, unit: q.numericUnit }
                : { kind: "rubric" };
        const [row] = await tx
          .insert(generatedQuestions)
          .values({
            attemptId,
            userId,
            targetId: attempt.targetId,
            position: i,
            type: q.type,
            text: q.text.trim(),
            context: q.context.trim(),
            competency: slot.competency,
            essential: slot.essential,
            difficulty: slot.difficulty,
            maxMarks: slot.marks,
            estimatedSeconds: q.estimatedSeconds,
            jobRequirement: q.jobRequirement,
            answerKey,
            explanation: q.explanation,
            fingerprint: fingerprint(q.text),
            normalizedText: normalizeText(q.text),
            promptVersion: QUESTION_PROMPT_VERSION,
          })
          .returning({ id: generatedQuestions.id });
        if (answerKey.kind === "options") {
          await tx.insert(questionOptions).values(q.options.map((text, idx) => ({ questionId: row.id, position: idx, text: text.trim(), isCorrect: q.correctOptionIndexes.includes(idx) })));
        }
        if (answerKey.kind === "rubric") {
          await tx.insert(gradingRubrics).values({ questionId: row.id, criteria: q.rubric, modelAnswer: q.modelAnswer });
        }
      }
      await tx.update(assessmentAttempts).set({ status: "ready", generatedAt: new Date(), error: null }).where(eq(assessmentAttempts.id, attemptId));
    });
    await notify(userId, { type: "assessment_generated", title: `Your ${stage.title} is ready`, body: `${finalQuestions.length} new questions were written for this attempt.`, href: `/assessments/${attemptId}` });
  } catch (e) {
    if (e instanceof UserFacingError || e instanceof AiUnavailableError) throw e;
    await db.update(assessmentAttempts).set({ status: "generation_failed", error: "Something went wrong while preparing this assessment. Please try again." }).where(eq(assessmentAttempts.id, attemptId));
    throw e;
  }
}

/* ───────────────────────────── Taking an attempt ───────────────────────────── */

export async function beginAttempt(userId: string, attemptId: string) {
  const now = new Date();
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt) throw new UserFacingError("That attempt could not be found.");
  if (attempt.status === "in_progress") return attempt;
  if (attempt.status !== "ready") throw new UserFacingError("This assessment is not ready to start.");
  const deadlineAt = attempt.timeLimitMinutes ? new Date(now.getTime() + attempt.timeLimitMinutes * 60_000) : null;
  const [updated] = await db
    .update(assessmentAttempts)
    .set({ status: "in_progress", startedAt: now, deadlineAt })
    .where(and(eq(assessmentAttempts.id, attemptId), eq(assessmentAttempts.status, "ready")))
    .returning();
  return updated ?? (await getOwnedAttempt(userId, attemptId))!;
}

/** If the server-side deadline has passed, the attempt is submitted automatically with whatever was saved. */
export async function expireIfNeeded(attempt: Attempt): Promise<Attempt> {
  if (attempt.status === "in_progress" && attempt.deadlineAt && attempt.deadlineAt.getTime() + 5000 < Date.now()) {
    await submitAttempt(attempt.userId, attempt.id, `auto:${attempt.id}`, true);
    return (await getOwnedAttempt(attempt.userId, attempt.id))!;
  }
  return attempt;
}

/** The only shape of a question that ever reaches the browser before submission: no keys, no rubric, no explanation. */
export async function getAttemptForTaking(userId: string, attemptId: string) {
  let attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt) return null;
  attempt = await expireIfNeeded(attempt);
  const meta = await getAttemptMeta(attempt);
  if (attempt.status !== "in_progress" && attempt.status !== "ready") return { attempt, meta, questions: [], answers: {} as Record<string, AnswerValue> };
  const qs = await db
    .select({
      id: generatedQuestions.id,
      position: generatedQuestions.position,
      type: generatedQuestions.type,
      text: generatedQuestions.text,
      context: generatedQuestions.context,
      competency: generatedQuestions.competency,
      difficulty: generatedQuestions.difficulty,
      maxMarks: generatedQuestions.maxMarks,
      estimatedSeconds: generatedQuestions.estimatedSeconds,
      unit: sql<string | null>`${generatedQuestions.answerKey}->>'unit'`,
    })
    .from(generatedQuestions)
    .where(eq(generatedQuestions.attemptId, attemptId))
    .orderBy(asc(generatedQuestions.position));
  const opts = qs.length
    ? await db
        .select({ id: questionOptions.id, questionId: questionOptions.questionId, text: questionOptions.text, position: questionOptions.position })
        .from(questionOptions)
        .where(inArray(questionOptions.questionId, qs.map((q) => q.id)))
        .orderBy(asc(questionOptions.position))
    : [];
  const saved = attempt.status === "in_progress" ? await db.select({ questionId: userAnswers.questionId, answer: userAnswers.answer }).from(userAnswers).where(eq(userAnswers.attemptId, attemptId)) : [];
  return {
    attempt,
    meta,
    questions: attempt.status === "in_progress" ? qs.map((q) => ({ ...q, options: opts.filter((o) => o.questionId === q.id).map((o) => ({ id: o.id, text: o.text })) })) : [],
    questionCount: qs.length,
    totalMarks: qs.reduce((s, q) => s + q.maxMarks, 0),
    estimatedMinutes: Math.max(1, Math.round(qs.reduce((s, q) => s + q.estimatedSeconds, 0) / 60)),
    answers: Object.fromEntries(saved.map((s) => [s.questionId, s.answer])) as Record<string, AnswerValue>,
  };
}

export async function getAttemptMeta(attempt: Attempt) {
  const target = await getOwnedTarget(attempt.userId, attempt.targetId);
  if (attempt.kind === "practice") {
    return { title: `Practice: ${attempt.practiceCompetency}`, stageKey: "practice" as const, position: null, objectives: [`Focused practice on ${attempt.practiceCompetency}`], targetTitle: target?.title ?? "" };
  }
  const [st] = await db
    .select({ stage: assessmentStages })
    .from(assessments)
    .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(eq(assessments.id, attempt.assessmentId!));
  return { title: st.stage.title, stageKey: st.stage.key as StageKey, position: st.stage.position, objectives: st.stage.objectives, targetTitle: target?.title ?? "" };
}

const answerSchema = z.object({
  optionIds: z.array(z.string().max(80)).max(8).optional(),
  bool: z.boolean().optional(),
  number: z.number().finite().nullable().optional(),
  text: z.string().max(8000).optional(),
});

export async function saveAnswer(userId: string, attemptId: string, questionId: string, rawAnswer: unknown, flagged?: boolean) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt) throw new UserFacingError("That attempt could not be found.");
  if (attempt.status !== "in_progress") throw new UserFacingError("This attempt is no longer accepting answers.");
  if (attempt.deadlineAt && Date.now() > attempt.deadlineAt.getTime() + SUBMIT_GRACE_MS) {
    await expireIfNeeded(attempt);
    throw new UserFacingError("Time is up. Your saved answers have been submitted.");
  }
  const [q] = await db.select({ id: generatedQuestions.id, type: generatedQuestions.type }).from(generatedQuestions).where(and(eq(generatedQuestions.id, questionId), eq(generatedQuestions.attemptId, attemptId)));
  if (!q) throw new UserFacingError("That question is not part of this attempt.");
  const parsed = answerSchema.safeParse(rawAnswer);
  if (!parsed.success) throw new UserFacingError("That answer could not be saved.");
  const a = parsed.data;
  // Keep only the field relevant to the question type.
  let answer: AnswerValue = {};
  if (q.type === "mcq_single" || q.type === "mcq_multi") {
    const valid = a.optionIds?.length ? (await db.select({ id: questionOptions.id }).from(questionOptions).where(and(eq(questionOptions.questionId, questionId), inArray(questionOptions.id, a.optionIds)))).map((o) => o.id) : [];
    answer = { optionIds: q.type === "mcq_single" ? valid.slice(0, 1) : valid };
  } else if (q.type === "true_false") answer = typeof a.bool === "boolean" ? { bool: a.bool } : {};
  else if (q.type === "numerical") answer = typeof a.number === "number" ? { number: a.number } : {};
  else answer = { text: (a.text ?? "").slice(0, 8000) };

  await db
    .insert(userAnswers)
    .values({ attemptId, questionId, userId, answer, savedAt: new Date() })
    .onConflictDoUpdate({ target: [userAnswers.attemptId, userAnswers.questionId], set: { answer, savedAt: new Date() } });
  if (typeof flagged === "boolean") {
    const set = new Set(attempt.flaggedForReview);
    if (flagged) set.add(questionId);
    else set.delete(questionId);
    await db.update(assessmentAttempts).set({ flaggedForReview: [...set] }).where(eq(assessmentAttempts.id, attemptId));
  }
  return { savedAt: new Date().toISOString() };
}

/* ───────────────────────────── Submission & grading ───────────────────────────── */

function hasContent(type: QuestionType, a: AnswerValue | undefined) {
  if (!a) return false;
  if (type === "mcq_single" || type === "mcq_multi") return (a.optionIds?.length ?? 0) > 0;
  if (type === "true_false") return typeof a.bool === "boolean";
  if (type === "numerical") return typeof a.number === "number";
  return (a.text ?? "").trim().length > 0;
}

/**
 * Idempotent, transaction-safe submission. The status flip from in_progress → grading is the lock:
 * a second submission (double click, retry, auto-submit racing a manual submit) finds no row to
 * update and simply reports the existing state.
 */
export async function submitAttempt(userId: string, attemptId: string, submissionKey: string, auto = false): Promise<{ status: Attempt["status"]; duplicate: boolean }> {
  const needsAi = await db.transaction(async (tx) => {
    const [locked] = await tx
      .update(assessmentAttempts)
      .set({ status: "grading", submittedAt: new Date(), submissionKey: submissionKey.slice(0, 120), autoSubmitted: auto, error: null })
      .where(and(eq(assessmentAttempts.id, attemptId), eq(assessmentAttempts.userId, userId), eq(assessmentAttempts.status, "in_progress")))
      .returning();
    if (!locked) return null;

    const qs = await tx.select().from(generatedQuestions).where(eq(generatedQuestions.attemptId, attemptId));
    const opts = qs.length ? await tx.select().from(questionOptions).where(inArray(questionOptions.questionId, qs.map((q) => q.id))) : [];
    const answers = await tx.select().from(userAnswers).where(eq(userAnswers.attemptId, attemptId));
    let pendingWritten = 0;
    for (const q of qs) {
      const existing = answers.find((a) => a.questionId === q.id);
      const answer = existing?.answer ?? {};
      if (isObjective(q.type)) {
        const mine = opts.filter((o) => o.questionId === q.id);
        const spec: ObjectiveQuestion =
          q.answerKey.kind === "boolean"
            ? { type: "true_false", maxMarks: q.maxMarks, correct: q.answerKey.value }
            : q.answerKey.kind === "numeric"
              ? { type: "numerical", maxMarks: q.maxMarks, value: q.answerKey.value, tolerance: q.answerKey.tolerance }
              : { type: q.type as "mcq_single" | "mcq_multi", maxMarks: q.maxMarks, optionIds: mine.map((o) => o.id), correctOptionIds: mine.filter((o) => o.isCorrect).map((o) => o.id) };
        const g = gradeObjective(spec, answer);
        const values = { awardedMarks: g.awarded, isCorrect: g.isCorrect, gradedBy: "deterministic" as const, feedback: { summary: g.answered ? "" : "Not answered." } };
        if (existing) await tx.update(userAnswers).set(values).where(eq(userAnswers.id, existing.id));
        else await tx.insert(userAnswers).values({ attemptId, questionId: q.id, userId, answer: {}, ...values });
      } else if (!hasContent(q.type, answer)) {
        const values = { awardedMarks: 0, isCorrect: false, gradedBy: "deterministic" as const, feedback: { summary: "Not answered." } };
        if (existing) await tx.update(userAnswers).set(values).where(eq(userAnswers.id, existing.id));
        else await tx.insert(userAnswers).values({ attemptId, questionId: q.id, userId, answer: {}, ...values });
      } else {
        pendingWritten++;
      }
    }
    return pendingWritten;
  });

  if (needsAi === null) {
    const current = await getOwnedAttempt(userId, attemptId);
    if (!current) throw new UserFacingError("That attempt could not be found.");
    if (current.status === "grading" || current.status === "graded") return { status: current.status, duplicate: true };
    throw new UserFacingError("This attempt cannot be submitted.");
  }
  if (needsAi === 0) {
    await finalizeAttempt(userId, attemptId);
    return { status: "graded", duplicate: false };
  }
  await enqueueJob({ userId, type: "attempt.grade", payload: { attemptId }, dedupeKey: `attempt.grade:${attemptId}` });
  return { status: "grading", duplicate: false };
}

export async function retryGrading(userId: string, attemptId: string) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt || attempt.status !== "grading") throw new UserFacingError("This attempt is not waiting to be graded.");
  await db.update(assessmentAttempts).set({ error: null }).where(eq(assessmentAttempts.id, attemptId));
  return enqueueJob({ userId, type: "attempt.grade", payload: { attemptId }, dedupeKey: `attempt.grade:${attemptId}` });
}

export async function runAttemptGrading(userId: string, attemptId: string, progress: Progress) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt || attempt.status !== "grading") return;
  await progress("Reading your written answers", 15);
  const pending = await db
    .select({ answer: userAnswers, q: generatedQuestions, rubric: gradingRubrics })
    .from(generatedQuestions)
    .innerJoin(userAnswers, and(eq(userAnswers.questionId, generatedQuestions.id), eq(userAnswers.attemptId, attemptId)))
    .leftJoin(gradingRubrics, eq(gradingRubrics.questionId, generatedQuestions.id))
    .where(and(eq(generatedQuestions.attemptId, attemptId), sql`${userAnswers.awardedMarks} is null`));
  if (pending.length) {
    await progress(`Evaluating ${pending.length} written answer${pending.length === 1 ? "" : "s"} against the rubric`, 40);
    try {
      const evaluations = await evaluateWrittenAnswers(
        pending.map((p) => ({ questionId: p.q.id, type: p.q.type, question: p.q.text, context: p.q.context, rubric: p.rubric?.criteria ?? [], modelAnswer: p.rubric?.modelAnswer ?? "", answer: p.answer.answer.text ?? "" })),
        userId,
      );
      for (const p of pending) {
        const ev = evaluations.get(p.q.id);
        const rubric = p.rubric?.criteria ?? [];
        if (!ev) throw new AiUnavailableError("Some written answers could not be evaluated. Your answers are saved — please retry grading.");
        const awarded = sumRubricAwards(ev.criteria, rubric, p.q.maxMarks);
        await db
          .update(userAnswers)
          .set({
            awardedMarks: awarded,
            isCorrect: awarded >= p.q.maxMarks * 0.7,
            gradedBy: "ai",
            feedback: { summary: ev.feedback, confidence: ev.confidence, criteria: rubric.map((r, i) => ({ criterion: r.criterion, max: r.points, awarded: Math.min(r.points, Math.max(0, ev.criteria[i]?.awarded ?? 0)), evidence: ev.criteria[i]?.evidence ?? "" })) },
          })
          .where(eq(userAnswers.id, p.answer.id));
      }
    } catch (e) {
      await db.update(assessmentAttempts).set({ error: "Your answers are saved. Written answers could not be evaluated because the AI service was unavailable — retry grading when ready." }).where(eq(assessmentAttempts.id, attemptId));
      throw e;
    }
  }
  await progress("Calculating your result", 85);
  await finalizeAttempt(userId, attemptId);
}

/** Computes the result from stored marks, records competency evidence, updates progression. Safe to call twice. */
export async function finalizeAttempt(userId: string, attemptId: string) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt || attempt.status !== "grading") return;
  const rows = await db
    .select({ q: generatedQuestions, a: userAnswers })
    .from(generatedQuestions)
    .leftJoin(userAnswers, and(eq(userAnswers.questionId, generatedQuestions.id), eq(userAnswers.attemptId, attemptId)))
    .where(eq(generatedQuestions.attemptId, attemptId));
  if (rows.some((r) => r.a?.awardedMarks === null || r.a?.awardedMarks === undefined)) return; // still waiting on AI grading

  const items: GradedItem[] = rows.map((r) => ({ competency: r.q.competency, essential: r.q.essential, maxMarks: r.q.maxMarks, awarded: r.a!.awardedMarks!, difficulty: r.q.difficulty, answered: hasContent(r.q.type, r.a!.answer) }));
  const outcome = computeAttemptOutcome(items, attempt.passingScore, attempt.minEssentialScore);
  const meta = await getAttemptMeta(attempt);
  const lowConfidence = rows.filter((r) => r.a?.feedback?.confidence === "low").length;
  const duration = attempt.startedAt && attempt.submittedAt ? Math.max(0, Math.round((attempt.submittedAt.getTime() - attempt.startedAt.getTime()) / 1000)) : 0;

  let previousBest: number | null = null;
  let stageJustPassed = false;
  const wrote = await db.transaction(async (tx) => {
    const [locked] = await tx.update(assessmentAttempts).set({ status: "graded", gradedAt: new Date(), error: null }).where(and(eq(assessmentAttempts.id, attemptId), eq(assessmentAttempts.status, "grading"))).returning({ id: assessmentAttempts.id });
    if (!locked) return false;
    await tx.insert(assessmentResults).values({
      attemptId,
      userId,
      targetId: attempt.targetId,
      stageKey: meta.stageKey,
      score: outcome.score,
      passed: outcome.passed,
      durationSeconds: duration,
      summary: { totalMarks: outcome.totalMarks, awardedMarks: outcome.awardedMarks, answered: outcome.answered, questionCount: items.length, essentialFailures: outcome.essentialFailures, needsManualReview: lowConfidence, avgDifficulty: outcome.avgDifficulty },
    });
    if (outcome.competencies.length) {
      await tx.insert(competencyScores).values(outcome.competencies.map((c) => ({ userId, targetId: attempt.targetId, attemptId, stageKey: meta.stageKey, competency: c.competency, awarded: c.awarded, possible: c.possible, percent: c.percent, avgDifficulty: c.avgDifficulty })));
    }
    if (attempt.kind === "stage" && attempt.assessmentId) {
      const [a] = await tx.select().from(assessments).where(eq(assessments.id, attempt.assessmentId));
      previousBest = a.bestScore;
      stageJustPassed = outcome.passed && a.passedAt === null;
      await tx
        .update(assessments)
        .set({ attemptsCount: a.attemptsCount + 1, lastScore: outcome.score, bestScore: Math.max(a.bestScore ?? 0, outcome.score), passedAt: a.passedAt ?? (outcome.passed ? new Date() : null) })
        .where(eq(assessments.id, a.id));
    }
    return true;
  });
  if (!wrote) return;

  try {
    await recordAttemptTopics({ userId, kind: attempt.kind, items: rows.map((r) => ({ bankQuestionId: r.q.bankQuestionId, categorySlug: r.q.categorySlug, subcategorySlug: r.q.subcategorySlug, awarded: r.a?.awardedMarks ?? 0, maxMarks: r.q.maxMarks })) });
  } catch (e) {
    await logError("topic-performance", e);
  }
  await notify(userId, {
    type: "assessment_results",
    title: `${meta.title}: ${outcome.score}%${attempt.kind === "stage" ? (outcome.passed ? " — passed" : " — not passed yet") : ""}`,
    body: outcome.essentialFailures.length ? `Essential skills below the minimum: ${outcome.essentialFailures.join(", ")}.` : "Your detailed feedback is ready.",
    href: `/assessments/${attemptId}/results`,
  });

  let pathwayComplete = false;
  if (attempt.kind === "stage") {
    const { unlocked, pathway } = await syncPathway(userId, attempt.targetId);
    for (const u of unlocked) await notify(userId, { type: "stage_unlocked", title: `Stage ${u.position} unlocked: ${u.title}`, body: `You passed ${meta.title}. “${u.title}” is now available.`, href: "/dashboard/assessments" });
    if (stageJustPassed) {
      const [{ remaining }] = await db.select({ remaining: sql<number>`count(*)::int` }).from(assessments).where(and(eq(assessments.pathwayId, pathway.id), sql`${assessments.passedAt} is null`));
      pathwayComplete = remaining === 0;
    }
  }
  await refreshRoadmapAfterResult(userId, attempt.targetId, outcome.competencies);
  await snapshotReadiness(userId, attempt.targetId).catch((e) => logError("readiness-snapshot", e));
  await evaluateAchievements(userId, attempt.kind === "stage" ? { stageKey: meta.stageKey, score: outcome.score, passed: outcome.passed, previousBest, pathwayComplete } : undefined);
}

/** New evidence adjusts the roadmap deterministically (mastered topics are skipped) and marks it for an update. */
async function refreshRoadmapAfterResult(userId: string, targetId: string, competencies: { competency: string; percent: number }[]) {
  const [roadmap] = await db.select().from(learningRoadmaps).where(and(eq(learningRoadmaps.userId, userId), eq(learningRoadmaps.targetId, targetId), eq(learningRoadmaps.status, "active")));
  if (!roadmap) return;
  const mastered = competencies.filter((c) => c.percent >= 85).map((c) => c.competency);
  let skipped = 0;
  if (mastered.length) {
    const res = await db
      .update(roadmapTasks)
      .set({ status: "skipped" })
      .where(and(eq(roadmapTasks.roadmapId, roadmap.id), eq(roadmapTasks.status, "todo"), inArray(roadmapTasks.competency, mastered), ne(roadmapTasks.type, "milestone")))
      .returning({ id: roadmapTasks.id });
    skipped = res.length;
  }
  await db.update(learningRoadmaps).set({ staleReason: "New assessment results are available. Update your roadmap to re-prioritise around them." }).where(eq(learningRoadmaps.id, roadmap.id));
  await notify(userId, { type: "roadmap_update", title: "Your learning roadmap has new evidence", body: skipped ? `${skipped} task${skipped === 1 ? "" : "s"} on skills you have now demonstrated were marked as no longer needed.` : "Update your roadmap to re-prioritise around your latest results.", href: "/dashboard/roadmap" });
}

/* ───────────────────────────── Results, flags and disputes ───────────────────────────── */

/** Answers, keys and explanations are only ever returned for graded attempts owned by the caller. */
export async function getAttemptResult(userId: string, attemptId: string) {
  let attempt = await getOwnedAttempt(userId, attemptId);
  if (!attempt) return null;
  attempt = await expireIfNeeded(attempt);
  const meta = await getAttemptMeta(attempt);
  if (attempt.status !== "graded") return { attempt, meta, result: null, questions: [], competencies: [], counts: null, topics: [] };
  const [result] = await db.select().from(assessmentResults).where(eq(assessmentResults.attemptId, attemptId));
  const qs = await db.query.generatedQuestions.findMany({ where: eq(generatedQuestions.attemptId, attemptId), orderBy: [asc(generatedQuestions.position)], with: { options: { orderBy: [asc(questionOptions.position)] }, rubric: true } });
  const answers = await db.select().from(userAnswers).where(eq(userAnswers.attemptId, attemptId));
  const competencies = await db.select().from(competencyScores).where(eq(competencyScores.attemptId, attemptId)).orderBy(asc(competencyScores.percent));

  // Score breakdown: correct, incorrect and unanswered are derived from stored marks, never from the browser.
  let correct = 0;
  let unanswered = 0;
  for (const q of qs) {
    const a = answers.find((x) => x.questionId === q.id);
    if (!a || !hasContent(q.type, a.answer)) unanswered++;
    else if (a.isCorrect) correct++;
  }
  const counts = { total: qs.length, correct, incorrect: qs.length - correct - unanswered, unanswered };

  // Topic-wise performance for bank questions (category and topic), weakest first.
  const taxonomy = await loadTaxonomy({ includeInactive: true });
  const names = new Map<string, { cat: string; sub: string }>();
  for (const c of taxonomy.categories) for (const sc of c.subcategories) names.set(`${c.slug}/${sc.slug}`, { cat: c.name, sub: sc.name });
  const topicAgg = new Map<string, { categorySlug: string; subcategorySlug: string; categoryName: string; subcategoryName: string; correct: number; total: number }>();
  for (const q of qs) {
    if (!q.categorySlug || !q.subcategorySlug) continue;
    const key = `${q.categorySlug}/${q.subcategorySlug}`;
    const nm = names.get(key);
    const e = topicAgg.get(key) ?? { categorySlug: q.categorySlug, subcategorySlug: q.subcategorySlug, categoryName: nm?.cat ?? q.categorySlug, subcategoryName: nm?.sub ?? q.subcategorySlug, correct: 0, total: 0 };
    e.total++;
    if (answers.find((x) => x.questionId === q.id)?.isCorrect) e.correct++;
    topicAgg.set(key, e);
  }
  const topics = [...topicAgg.values()].map((t) => ({ ...t, percent: Math.round((t.correct / t.total) * 1000) / 10, weak: t.correct / t.total < 0.7 })).sort((a, b) => a.percent - b.percent || b.total - a.total);
  return {
    attempt,
    meta,
    result,
    competencies,
    counts,
    topics,
    questions: qs.map((q) => {
      const a = answers.find((x) => x.questionId === q.id);
      return {
        id: q.id,
        position: q.position,
        type: q.type,
        text: q.text,
        context: q.context,
        competency: q.competency,
        categorySlug: q.categorySlug,
        subcategorySlug: q.subcategorySlug,
        difficulty: q.difficulty,
        maxMarks: q.maxMarks,
        explanation: q.explanation,
        answerKey: q.answerKey,
        options: q.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect })),
        modelAnswer: q.rubric?.modelAnswer ?? "",
        userFlagged: q.userFlagged,
        answer: a ? { id: a.id, value: a.answer, awardedMarks: a.awardedMarks ?? 0, isCorrect: a.isCorrect ?? false, gradedBy: a.gradedBy, feedback: a.feedback, disputeStatus: a.disputeStatus, disputeResolution: a.disputeResolution } : null,
      };
    }),
  };
}

export async function flagQuestion(userId: string, questionId: string, reason: string) {
  const clean = reason.trim().slice(0, 500);
  if (clean.length < 5) throw new UserFacingError("Briefly describe what is wrong with the question.");
  const updated = await db
    .update(generatedQuestions)
    .set({ userFlagged: true, userFlagReason: clean, flagResolvedAt: null })
    .where(and(eq(generatedQuestions.id, questionId), eq(generatedQuestions.userId, userId)))
    .returning({ id: generatedQuestions.id });
  if (!updated.length) throw new UserFacingError("That question could not be found.");
}

export async function requestAnswerReview(userId: string, answerId: string, reason: string) {
  const clean = reason.trim().slice(0, 800);
  if (clean.length < 10) throw new UserFacingError("Explain briefly why you think the feedback or marks are wrong.");
  const [a] = await db.select().from(userAnswers).where(and(eq(userAnswers.id, answerId), eq(userAnswers.userId, userId)));
  if (!a) throw new UserFacingError("That answer could not be found.");
  if (a.gradedBy !== "ai") throw new UserFacingError("Only AI-evaluated written answers can be sent for review. Use “Report question” for problems with objective questions.");
  if (a.disputeStatus) throw new UserFacingError("A review has already been requested for this answer.");
  await db.update(userAnswers).set({ disputeStatus: "open", disputeReason: clean, disputedAt: new Date() }).where(eq(userAnswers.id, answerId));
}

/** Used by administrators when a disputed mark is changed: recomputes the stored result from stored marks. */
export async function recomputeAttemptResult(attemptId: string) {
  const [attempt] = await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.id, attemptId));
  if (!attempt || attempt.status !== "graded") return;
  const rows = await db
    .select({ q: generatedQuestions, a: userAnswers })
    .from(generatedQuestions)
    .innerJoin(userAnswers, and(eq(userAnswers.questionId, generatedQuestions.id), eq(userAnswers.attemptId, attemptId)))
    .where(eq(generatedQuestions.attemptId, attemptId));
  const items: GradedItem[] = rows.map((r) => ({ competency: r.q.competency, essential: r.q.essential, maxMarks: r.q.maxMarks, awarded: r.a.awardedMarks ?? 0, difficulty: r.q.difficulty, answered: hasContent(r.q.type, r.a.answer) }));
  const outcome = computeAttemptOutcome(items, attempt.passingScore, attempt.minEssentialScore);
  const [prev] = await db.select().from(assessmentResults).where(eq(assessmentResults.attemptId, attemptId));
  await db.transaction(async (tx) => {
    await tx.update(assessmentResults).set({ score: outcome.score, passed: outcome.passed, summary: { ...prev.summary, awardedMarks: outcome.awardedMarks, essentialFailures: outcome.essentialFailures } }).where(eq(assessmentResults.attemptId, attemptId));
    await tx.delete(competencyScores).where(eq(competencyScores.attemptId, attemptId));
    if (outcome.competencies.length) {
      await tx.insert(competencyScores).values(outcome.competencies.map((c) => ({ userId: attempt.userId, targetId: attempt.targetId, attemptId, stageKey: prev.stageKey, competency: c.competency, awarded: c.awarded, possible: c.possible, percent: c.percent, avgDifficulty: c.avgDifficulty, createdAt: prev.createdAt })));
    }
    if (attempt.assessmentId) {
      const all = await tx
        .select({ score: assessmentResults.score, passed: assessmentResults.passed })
        .from(assessmentResults)
        .innerJoin(assessmentAttempts, eq(assessmentAttempts.id, assessmentResults.attemptId))
        .where(eq(assessmentAttempts.assessmentId, attempt.assessmentId));
      const [a] = await tx.select().from(assessments).where(eq(assessments.id, attempt.assessmentId));
      const anyPassed = all.some((r) => r.passed);
      await tx
        .update(assessments)
        .set({ bestScore: Math.max(...all.map((r) => r.score)), passedAt: anyPassed ? (a.passedAt ?? new Date()) : a.passedAt })
        .where(eq(assessments.id, attempt.assessmentId));
    }
  });
  if (attempt.kind === "stage") await syncPathway(attempt.userId, attempt.targetId);
  await snapshotReadiness(attempt.userId, attempt.targetId).catch((e) => logError("readiness-snapshot", e));
}

export async function listAttempts(userId: string, opts: { targetId?: string; kind?: "stage" | "practice"; limit?: number } = {}) {
  const where = [eq(assessmentAttempts.userId, userId)];
  if (opts.targetId) where.push(eq(assessmentAttempts.targetId, opts.targetId));
  if (opts.kind) where.push(eq(assessmentAttempts.kind, opts.kind));
  return db
    .select({
      id: assessmentAttempts.id,
      kind: assessmentAttempts.kind,
      practiceCompetency: assessmentAttempts.practiceCompetency,
      attemptNo: assessmentAttempts.attemptNo,
      status: assessmentAttempts.status,
      createdAt: assessmentAttempts.createdAt,
      difficultyTarget: assessmentAttempts.difficultyTarget,
      stageKey: assessmentResults.stageKey,
      score: assessmentResults.score,
      passed: assessmentResults.passed,
      durationSeconds: assessmentResults.durationSeconds,
      stageTitle: assessmentStages.title,
    })
    .from(assessmentAttempts)
    .leftJoin(assessmentResults, eq(assessmentResults.attemptId, assessmentAttempts.id))
    .leftJoin(assessments, eq(assessments.id, assessmentAttempts.assessmentId))
    .leftJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(and(...where))
    .orderBy(desc(assessmentAttempts.createdAt))
    .limit(opts.limit ?? 50);
}

export { ensurePathway };
