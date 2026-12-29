"use server";
import { revalidatePath, updateTag } from "next/cache";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { questionTypes, type QuestionType } from "@/lib/ai/schemas";
import { UserFacingError } from "@/lib/cv/extract";
import { db } from "@/lib/db";
import {
  announcements,
  assessmentStages,
  competencies,
  generatedQuestions,
  gradingRubrics,
  industries,
  jobRoles,
  roleRequirements,
  sessions,
  targetRoles,
  userAnswers,
  users,
  type QuestionMix,
} from "@/lib/db/schema";
import { DEFAULT_SETTINGS } from "@/lib/db/seed-data";
import { deleteAccount } from "@/lib/services/account";
import { recomputeAttemptResult } from "@/lib/services/assessments";
import { audit, notify } from "@/lib/services/platform";
import { setSetting } from "@/lib/settings";
import { slugify } from "@/lib/utils";
import { adminAction } from "./run";

/* Every export is wrapped in adminAction: the session and admin role are re-verified on the server for each call. */

const idSchema = z.string().min(1).max(80);

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    const path = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    throw new UserFacingError(issue ? `${path}${issue.message}` : "Check the values and try again.");
  }
  return r.data;
}

const refreshAdmin = () => revalidatePath("/admin", "layout");
const refreshRoleLibrary = () => {
  updateTag("role-library");
  refreshAdmin();
};

/* ───────────────────────────── Users ───────────────────────────── */

async function getUserOrThrow(userId: string) {
  const [u] = await db.select({ id: users.id, role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, userId));
  if (!u) throw new UserFacingError("That user could not be found.");
  return u;
}

export async function setUserRoleAction(userId: string, role: "user" | "admin") {
  return adminAction("user.role", async (admin) => {
    const id = parse(idSchema, userId);
    const next = parse(z.enum(["user", "admin"]), role);
    if (id === admin.id && next !== "admin") throw new UserFacingError("You cannot remove your own administrator role. Ask another administrator to do it.");
    const target = await getUserOrThrow(id);
    if (target.role === next) return;
    await db.update(users).set({ role: next }).where(eq(users.id, id));
    await audit(admin.id, next === "admin" ? "user.promote" : "user.demote", "user", id, { from: target.role, to: next });
    refreshAdmin();
  });
}

export async function setUserDisabledAction(userId: string, disabled: boolean) {
  return adminAction("user.disable", async (admin) => {
    const id = parse(idSchema, userId);
    const next = parse(z.boolean(), disabled);
    if (id === admin.id) throw new UserFacingError("You cannot disable your own account.");
    await getUserOrThrow(id);
    await db.update(users).set({ disabled: next }).where(eq(users.id, id));
    // Disabling signs the user out everywhere.
    if (next) await db.delete(sessions).where(eq(sessions.userId, id));
    await audit(admin.id, next ? "user.disable" : "user.enable", "user", id);
    refreshAdmin();
  });
}

export async function deleteUserAction(userId: string) {
  return adminAction("user.delete", async (admin) => {
    const id = parse(idSchema, userId);
    if (id === admin.id) throw new UserFacingError("You cannot delete your own account from the admin area. Use Settings in your own dashboard.");
    const target = await getUserOrThrow(id);
    await deleteAccount(id);
    await audit(admin.id, "user.delete", "user", id, { role: target.role });
    refreshAdmin();
  });
}

/* ───────────────────────────── Role library ───────────────────────────── */

const nameSchema = z.string().trim().min(2, "Enter at least 2 characters.").max(120, "Keep this under 120 characters.");

async function uniqueSlug(table: "industries" | "job_roles", base: string, exceptId?: string) {
  const root = slugify(base) || "item";
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? root : `${root.slice(0, 74)}-${n}`;
    const rows =
      table === "industries"
        ? await db.select({ id: industries.id }).from(industries).where(eq(industries.slug, slug))
        : await db.select({ id: jobRoles.id }).from(jobRoles).where(eq(jobRoles.slug, slug));
    if (!rows.length || rows[0].id === exceptId) return slug;
  }
  throw new UserFacingError("That name is already used too many times. Choose a more specific name.");
}

export async function createIndustryAction(name: string) {
  return adminAction("industry.create", async (admin) => {
    const clean = parse(nameSchema, name);
    const [dupe] = await db.select({ id: industries.id }).from(industries).where(sql`lower(${industries.name}) = ${clean.toLowerCase()}`);
    if (dupe) throw new UserFacingError("An industry with that name already exists.");
    const [row] = await db.insert(industries).values({ name: clean, slug: await uniqueSlug("industries", clean) }).returning({ id: industries.id });
    await audit(admin.id, "industry.create", "industry", row.id, { name: clean });
    refreshRoleLibrary();
    return { id: row.id };
  });
}

export async function renameIndustryAction(industryId: string, name: string) {
  return adminAction("industry.rename", async (admin) => {
    const id = parse(idSchema, industryId);
    const clean = parse(nameSchema, name);
    const [dupe] = await db.select({ id: industries.id }).from(industries).where(and(sql`lower(${industries.name}) = ${clean.toLowerCase()}`, ne(industries.id, id)));
    if (dupe) throw new UserFacingError("An industry with that name already exists.");
    // The slug is kept stable so existing references and URLs keep working.
    const updated = await db.update(industries).set({ name: clean }).where(eq(industries.id, id)).returning({ id: industries.id });
    if (!updated.length) throw new UserFacingError("That industry could not be found.");
    await audit(admin.id, "industry.rename", "industry", id, { name: clean });
    refreshRoleLibrary();
  });
}

export async function setIndustryActiveAction(industryId: string, isActive: boolean) {
  return adminAction("industry.active", async (admin) => {
    const id = parse(idSchema, industryId);
    const next = parse(z.boolean(), isActive);
    const updated = await db.update(industries).set({ isActive: next }).where(eq(industries.id, id)).returning({ id: industries.id });
    if (!updated.length) throw new UserFacingError("That industry could not be found.");
    await audit(admin.id, next ? "industry.activate" : "industry.deactivate", "industry", id);
    refreshRoleLibrary();
  });
}

const roleSchema = z.object({
  title: nameSchema,
  description: z.string().trim().max(1000, "Keep the description under 1,000 characters."),
  industryId: idSchema,
});

export async function createRoleAction(input: { title: string; description: string; industryId: string }) {
  return adminAction("role.create", async (admin) => {
    const data = parse(roleSchema, input);
    const [industry] = await db.select({ id: industries.id }).from(industries).where(eq(industries.id, data.industryId));
    if (!industry) throw new UserFacingError("Choose an industry for this role.");
    const [row] = await db
      .insert(jobRoles)
      .values({ title: data.title, description: data.description, industryId: data.industryId, slug: await uniqueSlug("job_roles", data.title) })
      .returning({ id: jobRoles.id });
    await audit(admin.id, "role.create", "job_role", row.id, { title: data.title });
    refreshRoleLibrary();
    return { id: row.id };
  });
}

export async function updateRoleAction(roleId: string, input: { title: string; description: string; industryId: string }) {
  return adminAction("role.update", async (admin) => {
    const id = parse(idSchema, roleId);
    const data = parse(roleSchema, input);
    const [industry] = await db.select({ id: industries.id }).from(industries).where(eq(industries.id, data.industryId));
    if (!industry) throw new UserFacingError("Choose an industry for this role.");
    const updated = await db.update(jobRoles).set({ title: data.title, description: data.description, industryId: data.industryId }).where(eq(jobRoles.id, id)).returning({ id: jobRoles.id });
    if (!updated.length) throw new UserFacingError("That role could not be found.");
    await audit(admin.id, "role.update", "job_role", id, { title: data.title });
    refreshRoleLibrary();
  });
}

export async function setRoleActiveAction(roleId: string, isActive: boolean) {
  return adminAction("role.active", async (admin) => {
    const id = parse(idSchema, roleId);
    const next = parse(z.boolean(), isActive);
    const updated = await db.update(jobRoles).set({ isActive: next }).where(eq(jobRoles.id, id)).returning({ id: jobRoles.id });
    if (!updated.length) throw new UserFacingError("That role could not be found.");
    await audit(admin.id, next ? "role.activate" : "role.deactivate", "job_role", id);
    refreshRoleLibrary();
  });
}

export async function deleteRoleAction(roleId: string) {
  return adminAction("role.delete", async (admin) => {
    const id = parse(idSchema, roleId);
    const [role] = await db.select({ id: jobRoles.id, title: jobRoles.title }).from(jobRoles).where(eq(jobRoles.id, id));
    if (!role) throw new UserFacingError("That role could not be found.");
    // Deleting would strip the competency framework from users who are already working towards this role.
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(targetRoles).where(eq(targetRoles.jobRoleId, id));
    if (n > 0) throw new UserFacingError(`${n} ${n === 1 ? "user target depends" : "user targets depend"} on this role. Deactivate it instead so existing pathways keep working.`);
    await db.delete(jobRoles).where(eq(jobRoles.id, id));
    await audit(admin.id, "role.delete", "job_role", id, { title: role.title });
    refreshRoleLibrary();
  });
}

const requirementSchema = z.object({
  id: idSchema.optional(),
  name: z.string().trim().min(2, "Enter the competency name.").max(120, "Keep the name under 120 characters."),
  kind: z.enum(["skill", "tool"]),
  importance: z.enum(["required", "preferred"]),
  essential: z.boolean(),
  requiredProficiency: z.number().int("Use a whole number.").min(0, "Proficiency must be 0–100.").max(100, "Proficiency must be 0–100."),
  whyItMatters: z.string().trim().max(500, "Keep this under 500 characters."),
});
export type RequirementInput = z.infer<typeof requirementSchema>;

async function ensureCompetency(name: string, kind: "skill" | "tool") {
  const slug = slugify(name);
  if (!slug) throw new UserFacingError("The competency name must contain letters or numbers.");
  const [existing] = await db.select({ id: competencies.id }).from(competencies).where(eq(competencies.slug, slug));
  if (existing) return existing.id;
  const [created] = await db
    .insert(competencies)
    .values({ name, slug, category: kind === "tool" ? "tool" : "technical" })
    .onConflictDoNothing()
    .returning({ id: competencies.id });
  if (created) return created.id;
  const [again] = await db.select({ id: competencies.id }).from(competencies).where(eq(competencies.slug, slug));
  return again.id;
}

export async function saveRequirementAction(roleId: string, input: RequirementInput) {
  return adminAction("requirement.save", async (admin) => {
    const role = parse(idSchema, roleId);
    const data = parse(requirementSchema, input);
    const [exists] = await db.select({ id: jobRoles.id }).from(jobRoles).where(eq(jobRoles.id, role));
    if (!exists) throw new UserFacingError("That role could not be found.");
    const [dupe] = await db
      .select({ id: roleRequirements.id })
      .from(roleRequirements)
      .where(and(eq(roleRequirements.jobRoleId, role), sql`lower(${roleRequirements.name}) = ${data.name.toLowerCase()}`, data.id ? ne(roleRequirements.id, data.id) : undefined));
    if (dupe) throw new UserFacingError("This role already has a competency with that name.");
    const competencyId = await ensureCompetency(data.name, data.kind);
    const values = { name: data.name, kind: data.kind, importance: data.importance, essential: data.essential, requiredProficiency: data.requiredProficiency, whyItMatters: data.whyItMatters, competencyId };
    if (data.id) {
      const updated = await db.update(roleRequirements).set(values).where(and(eq(roleRequirements.id, data.id), eq(roleRequirements.jobRoleId, role))).returning({ id: roleRequirements.id });
      if (!updated.length) throw new UserFacingError("That competency could not be found on this role.");
      await audit(admin.id, "requirement.update", "role_requirement", data.id, { roleId: role, name: data.name });
      refreshRoleLibrary();
      return { id: data.id };
    }
    const [row] = await db.insert(roleRequirements).values({ ...values, jobRoleId: role }).returning({ id: roleRequirements.id });
    await audit(admin.id, "requirement.create", "role_requirement", row.id, { roleId: role, name: data.name });
    refreshRoleLibrary();
    return { id: row.id };
  });
}

export async function deleteRequirementAction(requirementId: string) {
  return adminAction("requirement.delete", async (admin) => {
    const id = parse(idSchema, requirementId);
    // Only library-role requirements are managed here; requirements from users' own job descriptions are never touched.
    const deleted = await db.delete(roleRequirements).where(and(eq(roleRequirements.id, id), sql`${roleRequirements.jobRoleId} is not null`)).returning({ name: roleRequirements.name, roleId: roleRequirements.jobRoleId });
    if (!deleted.length) throw new UserFacingError("That competency could not be found.");
    await audit(admin.id, "requirement.delete", "role_requirement", id, { roleId: deleted[0].roleId, name: deleted[0].name });
    refreshRoleLibrary();
  });
}

/* ───────────────────────────── Assessment stages ───────────────────────────── */

const stageTextSchema = z.object({
  title: z.string().trim().min(3, "Enter a title.").max(120, "Keep the title under 120 characters."),
  description: z.string().trim().min(1, "Enter a description.").max(800, "Keep the description under 800 characters."),
  objectives: z.array(z.string().trim().min(1).max(240, "Keep each objective under 240 characters.")).max(10, "Use at most 10 objectives."),
});

const stageSchema = stageTextSchema.extend({
  passingScore: z.number().int("Use a whole number.").min(1, "Passing score must be 1–100.").max(100, "Passing score must be 1–100."),
  minEssentialScore: z.number().int("Use a whole number.").min(0, "Minimum essential-skill score must be 0–100.").max(100, "Minimum essential-skill score must be 0–100."),
  questionCount: z.number().int("Use a whole number.").min(3, "Use between 3 and 30 questions.").max(30, "Use between 3 and 30 questions."),
  timeLimitMinutes: z.number().int("Use whole minutes.").min(5, "Time limit must be 5–240 minutes, or blank for untimed.").max(240, "Time limit must be 5–240 minutes, or blank for untimed.").nullable(),
  baseDifficulty: z.number().int("Use a whole number.").min(1, "Base difficulty must be 1–5.").max(5, "Base difficulty must be 1–5."),
  questionMix: z.record(z.string(), z.number().int().min(0).max(30)),
});
export type StageInput = z.infer<typeof stageSchema>;

export async function updateStageAction(stageId: string, input: StageInput) {
  return adminAction("stage.update", async (admin) => {
    const id = parse(idSchema, stageId);
    const [stage] = await db.select({ id: assessmentStages.id, key: assessmentStages.key }).from(assessmentStages).where(eq(assessmentStages.id, id));
    if (!stage) throw new UserFacingError("That stage could not be found.");

    if (stage.key === "profile_review") {
      // Profile review has no questions: only its text is configurable.
      const text = parse(stageTextSchema, input);
      await db.update(assessmentStages).set(text).where(eq(assessmentStages.id, id));
      await audit(admin.id, "stage.update", "assessment_stage", id, { key: stage.key });
      refreshAdmin();
      return;
    }

    const data = parse(stageSchema, input);
    const mix: QuestionMix = {};
    let total = 0;
    for (const [type, count] of Object.entries(data.questionMix)) {
      if (!questionTypes.includes(type as QuestionType)) throw new UserFacingError("The question mix contains an unknown question type.");
      if (count > 0) {
        mix[type as QuestionType] = count;
        total += count;
      }
    }
    if (total !== data.questionCount) throw new UserFacingError(`The question mix adds up to ${total}, but the question count is ${data.questionCount}. They must match.`);
    await db.update(assessmentStages).set({ ...data, questionMix: mix }).where(eq(assessmentStages.id, id));
    await audit(admin.id, "stage.update", "assessment_stage", id, { key: stage.key, passingScore: data.passingScore, questionCount: data.questionCount });
    refreshAdmin();
  });
}

/* ───────────────────────────── Settings ───────────────────────────── */

const weight = z.number().int("Use whole numbers.").min(0, "Weights must be 0–100.").max(100, "Weights must be 0–100.");
const weightsSchema = z.object({ cvRelevance: weight, foundation: weight, roleSkills: weight, applied: weight, interview: weight, final: weight });

export async function saveScoringWeightsAction(input: z.infer<typeof weightsSchema>) {
  return adminAction("settings.scoring", async (admin) => {
    const data = parse(weightsSchema, input);
    if (Object.values(data).reduce((a, b) => a + b, 0) <= 0) throw new UserFacingError("At least one component needs a weight above 0.");
    await setSetting("scoringWeights", data);
    await audit(admin.id, "settings.scoringWeights", "setting", "scoringWeights", data);
    refreshAdmin();
  });
}

export async function resetScoringWeightsAction() {
  return adminAction("settings.scoring.reset", async (admin) => {
    const defaults = { ...DEFAULT_SETTINGS.scoringWeights };
    await setSetting("scoringWeights", defaults);
    await audit(admin.id, "settings.scoringWeights.reset", "setting", "scoringWeights", defaults);
    refreshAdmin();
    return defaults;
  });
}

const rulesSchema = z.object({
  similarityThreshold: z.number().min(0.5, "Similarity threshold must be 0.5–0.95.").max(0.95, "Similarity threshold must be 0.5–0.95."),
  recentQuestionWindow: z.number().int("Use a whole number.").min(20, "The exclusion window must be 20–500 questions.").max(500, "The exclusion window must be 20–500 questions."),
  independentReview: z.boolean(),
  minAcceptedRatio: z.number().min(0.5, "Minimum accepted ratio must be 0.5–1.").max(1, "Minimum accepted ratio must be 0.5–1."),
  practiceQuestionCount: z.number().int("Use a whole number.").min(3, "Practice sets must have 3–10 questions.").max(10, "Practice sets must have 3–10 questions."),
});

export async function saveGenerationRulesAction(input: z.infer<typeof rulesSchema>) {
  return adminAction("settings.generation", async (admin) => {
    const data = parse(rulesSchema, input);
    await setSetting("generationRules", data);
    await audit(admin.id, "settings.generationRules", "setting", "generationRules", data);
    refreshAdmin();
  });
}

const limit = z.number().int("Use whole numbers.").min(1, "Limits must be 1–1,000.").max(1000, "Limits must be 1–1,000.");
const limitsSchema = z.object({ coachMessagesPerDay: limit, generationsPerDay: limit, interviewSessionsPerDay: limit, cvAnalysesPerDay: limit });

export async function saveUsageLimitsAction(input: z.infer<typeof limitsSchema>) {
  return adminAction("settings.limits", async (admin) => {
    const data = parse(limitsSchema, input);
    await setSetting("usageLimits", data);
    await audit(admin.id, "settings.usageLimits", "setting", "usageLimits", data);
    refreshAdmin();
  });
}

export async function saveAiModelOverrideAction(model: string) {
  return adminAction("settings.ai", async (admin) => {
    const clean = parse(z.string().trim().max(100, "Keep the model name under 100 characters."), model);
    if (clean && !/^[A-Za-z0-9][A-Za-z0-9._:/@-]*$/.test(clean)) throw new UserFacingError("A model name may contain only letters, numbers and . _ : / @ -");
    await setSetting("aiOverrides", clean ? { model: clean } : {});
    await audit(admin.id, "settings.aiOverrides", "setting", "aiOverrides", { model: clean || null });
    refreshAdmin();
  });
}

/* ───────────────────────────── Flagged questions ───────────────────────────── */

export async function resolveFlagAction(questionId: string) {
  return adminAction("flag.resolve", async (admin) => {
    const id = parse(idSchema, questionId);
    const updated = await db
      .update(generatedQuestions)
      .set({ flagResolvedAt: new Date() })
      .where(and(eq(generatedQuestions.id, id), eq(generatedQuestions.userFlagged, true)))
      .returning({ id: generatedQuestions.id });
    if (!updated.length) throw new UserFacingError("That flagged question could not be found.");
    await audit(admin.id, "flag.resolve", "generated_question", id);
    refreshAdmin();
  });
}

/* ───────────────────────────── Disputes ───────────────────────────── */

export type DisputeDetail = {
  answerId: string;
  attemptId: string;
  question: { text: string; context: string; competency: string; type: string; maxMarks: number };
  rubric: { criterion: string; points: number }[];
  modelAnswer: string;
  answerText: string;
  feedback: { summary: string; confidence: string | null; criteria: { criterion: string; awarded: number; max: number; evidence: string }[] } | null;
  awardedMarks: number | null;
  reason: string;
  disputedAt: string | null;
};

/**
 * Opening a dispute reveals one user answer to the administrator. That access is the minimum
 * needed to resolve the dispute, and every open is written to the audit log.
 */
export async function openDisputeAction(answerId: string) {
  return adminAction("dispute.view", async (admin): Promise<DisputeDetail> => {
    const id = parse(idSchema, answerId);
    const [row] = await db
      .select({ a: userAnswers, q: generatedQuestions, rubric: gradingRubrics })
      .from(userAnswers)
      .innerJoin(generatedQuestions, eq(generatedQuestions.id, userAnswers.questionId))
      .leftJoin(gradingRubrics, eq(gradingRubrics.questionId, generatedQuestions.id))
      .where(and(eq(userAnswers.id, id), eq(userAnswers.disputeStatus, "open")));
    if (!row) throw new UserFacingError("That dispute is no longer open.");
    await audit(admin.id, "dispute.view", "user_answer", id, { attemptId: row.a.attemptId });
    return {
      answerId: row.a.id,
      attemptId: row.a.attemptId,
      question: { text: row.q.text, context: row.q.context, competency: row.q.competency, type: row.q.type, maxMarks: row.q.maxMarks },
      rubric: row.rubric?.criteria ?? [],
      modelAnswer: row.rubric?.modelAnswer ?? "",
      answerText: row.a.answer.text ?? "",
      feedback: row.a.feedback
        ? {
            summary: row.a.feedback.summary,
            confidence: row.a.feedback.confidence ?? null,
            criteria: (row.a.feedback.criteria ?? []).map((c) => ({ criterion: c.criterion, awarded: c.awarded, max: c.max, evidence: c.evidence })),
          }
        : null,
      awardedMarks: row.a.awardedMarks,
      reason: row.a.disputeReason ?? "",
      disputedAt: row.a.disputedAt?.toISOString() ?? null,
    };
  });
}

const resolveSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("uphold"), note: z.string().trim().min(10, "Write a resolution note of at least 10 characters.").max(800, "Keep the note under 800 characters.") }),
  z.object({
    decision: z.literal("adjust"),
    marks: z.number().min(0, "Marks cannot be negative."),
    note: z.string().trim().min(10, "Write a resolution note of at least 10 characters.").max(800, "Keep the note under 800 characters."),
  }),
]);

export async function resolveDisputeAction(answerId: string, input: { decision: "uphold"; note: string } | { decision: "adjust"; marks: number; note: string }) {
  return adminAction("dispute.resolve", async (admin) => {
    const id = parse(idSchema, answerId);
    const data = parse(resolveSchema, input);
    const [row] = await db
      .select({ a: userAnswers, maxMarks: generatedQuestions.maxMarks })
      .from(userAnswers)
      .innerJoin(generatedQuestions, eq(generatedQuestions.id, userAnswers.questionId))
      .where(and(eq(userAnswers.id, id), eq(userAnswers.disputeStatus, "open")));
    if (!row) throw new UserFacingError("That dispute is no longer open. It may already have been resolved.");

    if (data.decision === "adjust") {
      if (data.marks > row.maxMarks) throw new UserFacingError(`Marks must be between 0 and ${row.maxMarks}.`);
      const marks = Math.round(data.marks * 100) / 100;
      await db
        .update(userAnswers)
        .set({ awardedMarks: marks, isCorrect: marks >= row.maxMarks * 0.7, gradedBy: "admin", disputeStatus: "adjusted", disputeResolution: data.note })
        .where(and(eq(userAnswers.id, id), eq(userAnswers.disputeStatus, "open")));
      await recomputeAttemptResult(row.a.attemptId);
      await audit(admin.id, "dispute.adjust", "user_answer", id, { attemptId: row.a.attemptId, from: row.a.awardedMarks, to: marks, maxMarks: row.maxMarks });
      await notify(row.a.userId, {
        type: "dispute",
        title: "Your review request was resolved: marks adjusted",
        body: `A reviewer changed your marks for one answer from ${row.a.awardedMarks ?? 0} to ${marks} out of ${row.maxMarks}. Your result has been recalculated. Reviewer's note: ${data.note}`,
        href: `/assessments/${row.a.attemptId}/results`,
      });
    } else {
      await db
        .update(userAnswers)
        .set({ disputeStatus: "upheld", disputeResolution: data.note })
        .where(and(eq(userAnswers.id, id), eq(userAnswers.disputeStatus, "open")));
      await audit(admin.id, "dispute.uphold", "user_answer", id, { attemptId: row.a.attemptId, marks: row.a.awardedMarks });
      await notify(row.a.userId, {
        type: "dispute",
        title: "Your review request was resolved: marks unchanged",
        body: `A reviewer checked your answer against the rubric and kept the original marks (${row.a.awardedMarks ?? 0} out of ${row.maxMarks}). Reviewer's note: ${data.note}`,
        href: `/assessments/${row.a.attemptId}/results`,
      });
    }
    refreshAdmin();
  });
}

/* ───────────────────────────── Announcements ───────────────────────────── */

const announcementSchema = z.object({
  title: z.string().trim().min(3, "Enter a title of at least 3 characters.").max(140, "Keep the title under 140 characters."),
  body: z.string().trim().min(3, "Enter the announcement text.").max(1200, "Keep the announcement under 1,200 characters."),
});

export async function createAnnouncementAction(input: { title: string; body: string }) {
  return adminAction("announcement.create", async (admin) => {
    const data = parse(announcementSchema, input);
    const [row] = await db.insert(announcements).values(data).returning({ id: announcements.id });
    await audit(admin.id, "announcement.create", "announcement", row.id, { title: data.title });
    refreshAdmin();
    revalidatePath("/dashboard", "layout");
    return { id: row.id };
  });
}

export async function setAnnouncementActiveAction(announcementId: string, isActive: boolean) {
  return adminAction("announcement.active", async (admin) => {
    const id = parse(idSchema, announcementId);
    const next = parse(z.boolean(), isActive);
    const updated = await db.update(announcements).set({ isActive: next }).where(eq(announcements.id, id)).returning({ id: announcements.id });
    if (!updated.length) throw new UserFacingError("That announcement could not be found.");
    await audit(admin.id, next ? "announcement.activate" : "announcement.deactivate", "announcement", id);
    refreshAdmin();
    revalidatePath("/dashboard", "layout");
  });
}

export async function deleteAnnouncementAction(announcementId: string) {
  return adminAction("announcement.delete", async (admin) => {
    const id = parse(idSchema, announcementId);
    const deleted = await db.delete(announcements).where(eq(announcements.id, id)).returning({ title: announcements.title });
    if (!deleted.length) throw new UserFacingError("That announcement could not be found.");
    await audit(admin.id, "announcement.delete", "announcement", id, { title: deleted[0].title });
    refreshAdmin();
    revalidatePath("/dashboard", "layout");
  });
}
