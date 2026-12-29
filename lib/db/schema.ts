import { relations, sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type {
  AnswerEvaluation,
  CvAnalysis,
  CvProfile,
  InterviewFeedback,
  InterviewQuestion,
  JdExtraction,
  MatchStatus,
  QuestionType,
  ReadinessNarrative,
  RoleRecommendation,
} from "@/lib/ai/schemas";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ───────────────────────────── Auth (Better Auth) ───────────────────────────── */

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("user"),
  disabled: boolean("disabled").notNull().default(false),
  onboardedAt: ts("onboarded_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ───────────────────────────── Profile ───────────────────────────── */

export type NotificationPrefs = {
  email: boolean;
  cvAnalysis: boolean;
  assessments: boolean;
  stageUnlocked: boolean;
  learningReminders: boolean;
  roadmapUpdates: boolean;
  achievements: boolean;
};
export const defaultNotificationPrefs: NotificationPrefs = {
  email: false,
  cvAnalysis: true,
  assessments: true,
  stageUnlocked: true,
  learningReminders: true,
  roadmapUpdates: true,
  achievements: true,
};

export type StoredRecommendations = { generatedAt: string; items: RoleRecommendation[] };

export const careerProfiles = pgTable("career_profiles", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  educationLevel: text("education_level"),
  experienceLevel: text("experience_level"),
  currentField: text("current_field"),
  targetRoleText: text("target_role_text"),
  preferredIndustry: text("preferred_industry"),
  language: text("language").notNull().default("English"),
  objective: text("objective"),
  interests: text("interests"),
  studyHoursPerWeek: integer("study_hours_per_week").notNull().default(6),
  /** The CV-derived profile the user explicitly confirmed. Source of truth for all AI personalisation. */
  confirmedProfile: jsonb("confirmed_profile").$type<CvProfile>(),
  profileConfirmedAt: ts("profile_confirmed_at"),
  notificationPrefs: jsonb("notification_prefs").$type<NotificationPrefs>().notNull().default(defaultNotificationPrefs),
  recommendations: jsonb("recommendations").$type<StoredRecommendations>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── CVs ───────────────────────────── */

export const cvs = pgTable(
  "cvs",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("cvs_user_idx").on(t.userId)],
);

export const cvVersions = pgTable(
  "cv_versions",
  {
    id: id(),
    cvId: text("cv_id")
      .notNull()
      .references(() => cvs.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    source: text("source").$type<"upload" | "studio">().notNull().default("upload"),
    fileName: text("file_name"),
    mimeType: text("mime_type"),
    sizeBytes: integer("size_bytes"),
    storageDriver: text("storage_driver"),
    storageKey: text("storage_key"),
    extractedText: text("extracted_text"),
    /** Raw AI extraction. */
    parsed: jsonb("parsed").$type<CvProfile>(),
    /** The user-reviewed version of `parsed`. */
    confirmed: jsonb("confirmed").$type<CvProfile>(),
    status: text("status").$type<"uploaded" | "parsing" | "review" | "confirmed" | "failed">().notNull().default("uploaded"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("cv_versions_cv_idx").on(t.cvId), uniqueIndex("cv_versions_no_uq").on(t.cvId, t.versionNo)],
);

export const cvAnalyses = pgTable(
  "cv_analyses",
  {
    id: id(),
    cvVersionId: text("cv_version_id")
      .notNull()
      .references(() => cvVersions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id").references(() => targetRoles.id, { onDelete: "set null" }),
    targetTitle: text("target_title"),
    qualityScore: real("quality_score").notNull(),
    atsScore: real("ats_score").notNull(),
    relevanceScore: real("relevance_score").notNull(),
    report: jsonb("report").$type<CvAnalysis>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("cv_analyses_version_idx").on(t.cvVersionId), index("cv_analyses_user_idx").on(t.userId)],
);

export const extractedSkills = pgTable(
  "extracted_skills",
  {
    id: id(),
    cvVersionId: text("cv_version_id")
      .notNull()
      .references(() => cvVersions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").$type<"technical" | "soft" | "tool" | "language" | "certification">().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("extracted_skills_version_idx").on(t.cvVersionId)],
);

/* ───────────────────────────── Role library ───────────────────────────── */

export const industries = pgTable("industries", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const jobRoles = pgTable(
  "job_roles",
  {
    id: id(),
    industryId: text("industry_id")
      .notNull()
      .references(() => industries.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description").notNull().default(""),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("job_roles_industry_idx").on(t.industryId)],
);

export const competencies = pgTable("competencies", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  category: text("category").$type<"technical" | "professional" | "foundation" | "tool">().notNull().default("technical"),
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

export const jobDescriptions = pgTable(
  "job_descriptions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    rawText: text("raw_text").notNull(),
    parsed: jsonb("parsed").$type<JdExtraction>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("job_descriptions_user_idx").on(t.userId)],
);

/** A requirement belongs either to a library role or to a user's pasted job description. */
export const roleRequirements = pgTable(
  "role_requirements",
  {
    id: id(),
    jobRoleId: text("job_role_id").references(() => jobRoles.id, { onDelete: "cascade" }),
    jobDescriptionId: text("job_description_id").references(() => jobDescriptions.id, { onDelete: "cascade" }),
    competencyId: text("competency_id").references(() => competencies.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    kind: text("kind").$type<"skill" | "tool" | "education" | "experience">().notNull().default("skill"),
    importance: text("importance").$type<"required" | "preferred">().notNull().default("required"),
    essential: boolean("essential").notNull().default(false),
    requiredProficiency: integer("required_proficiency").notNull().default(70),
    whyItMatters: text("why_it_matters").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("role_req_role_idx").on(t.jobRoleId), index("role_req_jd_idx").on(t.jobDescriptionId)],
);

export type TargetMatchItem = { requirementId: string; name: string; kind: string; importance: string; status: MatchStatus; evidence: string };
export type TargetMatch = { score: number; explanation: string; summary: string; items: TargetMatchItem[]; computedAt: string; cvVersionId: string | null };

export const targetRoles = pgTable(
  "target_roles",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    jobRoleId: text("job_role_id").references(() => jobRoles.id, { onDelete: "set null" }),
    jobDescriptionId: text("job_description_id").references(() => jobDescriptions.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    isActive: boolean("is_active").notNull().default(false),
    match: jsonb("match").$type<TargetMatch>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("target_roles_user_idx").on(t.userId)],
);

/* ───────────────────────────── Assessments ───────────────────────────── */

export type StageKey = "profile_review" | "foundation" | "role_skills" | "applied" | "interview" | "final";
export type QuestionMix = Partial<Record<QuestionType, number>>;

/** Global, admin-configurable stage templates. */
export const assessmentStages = pgTable("assessment_stages", {
  id: id(),
  key: text("key").$type<StageKey>().notNull().unique(),
  position: integer("position").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  objectives: jsonb("objectives").$type<string[]>().notNull().default([]),
  passingScore: integer("passing_score").notNull().default(70),
  minEssentialScore: integer("min_essential_score").notNull().default(50),
  questionCount: integer("question_count").notNull().default(10),
  timeLimitMinutes: integer("time_limit_minutes"),
  questionMix: jsonb("question_mix").$type<QuestionMix>().notNull().default({}),
  baseDifficulty: integer("base_difficulty").notNull().default(2),
  /** 'bank' selects stored MCQs with no AI call; 'ai' keeps the original AI question writer. */
  questionSource: text("question_source").$type<"bank" | "ai">().notNull().default("bank"),
  /** Bank question kinds this stage draws from. Empty = any kind. */
  bankKinds: jsonb("bank_kinds").$type<BankKind[]>().notNull().default([]),
  updatedAt: updatedAt(),
});

export const assessmentPathways = pgTable(
  "assessment_pathways",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id")
      .notNull()
      .references(() => targetRoles.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("pathways_user_target_uq").on(t.userId, t.targetId)],
);

/** One row per stage per pathway: the user's standing in that stage. */
export const assessments = pgTable(
  "assessments",
  {
    id: id(),
    pathwayId: text("pathway_id")
      .notNull()
      .references(() => assessmentPathways.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stageId: text("stage_id")
      .notNull()
      .references(() => assessmentStages.id, { onDelete: "cascade" }),
    stageKey: text("stage_key").$type<StageKey>().notNull(),
    position: integer("position").notNull(),
    status: text("status").$type<"locked" | "available" | "passed">().notNull().default("locked"),
    bestScore: real("best_score"),
    lastScore: real("last_score"),
    attemptsCount: integer("attempts_count").notNull().default(0),
    passedAt: ts("passed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("assessments_pathway_stage_uq").on(t.pathwayId, t.stageId), index("assessments_user_idx").on(t.userId)],
);

export type BlueprintSlot = { slot: number; competency: string; type: QuestionType; difficulty: number; marks: number; essential: boolean };
export type AttemptStatus = "generating" | "ready" | "in_progress" | "grading" | "graded" | "generation_failed";

export const assessmentAttempts = pgTable(
  "assessment_attempts",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id")
      .notNull()
      .references(() => targetRoles.id, { onDelete: "cascade" }),
    /** Null for Practice Center attempts. */
    assessmentId: text("assessment_id").references(() => assessments.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"stage" | "practice">().notNull().default("stage"),
    practiceCompetency: text("practice_competency"),
    /** How this attempt's questions were produced. */
    source: text("source").$type<"bank" | "ai">().notNull().default("ai"),
    /** Practice-center setup (category, subcategory, difficulty, count, mode). Null for stage attempts. */
    practiceScope: jsonb("practice_scope").$type<PracticeScope>(),
    attemptNo: integer("attempt_no").notNull().default(1),
    status: text("status").$type<AttemptStatus>().notNull().default("generating"),
    difficultyTarget: real("difficulty_target").notNull().default(2),
    blueprint: jsonb("blueprint").$type<BlueprintSlot[]>().notNull().default([]),
    timeLimitMinutes: integer("time_limit_minutes"),
    passingScore: integer("passing_score").notNull().default(70),
    minEssentialScore: integer("min_essential_score").notNull().default(50),
    generatedAt: ts("generated_at"),
    startedAt: ts("started_at"),
    deadlineAt: ts("deadline_at"),
    submittedAt: ts("submitted_at"),
    gradedAt: ts("graded_at"),
    submissionKey: text("submission_key"),
    autoSubmitted: boolean("auto_submitted").notNull().default(false),
    flaggedForReview: jsonb("flagged_for_review").$type<string[]>().notNull().default([]),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("attempts_user_idx").on(t.userId, t.createdAt),
    index("attempts_assessment_idx").on(t.assessmentId),
    index("attempts_target_idx").on(t.targetId),
    uniqueIndex("attempts_submission_key_uq").on(t.submissionKey),
    // At most one unfinished attempt per stage, enforced by the database so a double click cannot create two.
    uniqueIndex("attempts_one_open_per_stage").on(t.assessmentId).where(sql`${t.status} in ('generating','ready','in_progress','grading') and ${t.assessmentId} is not null`),
  ],
);

export type AnswerKey =
  | { kind: "options" }
  | { kind: "boolean"; value: boolean }
  | { kind: "numeric"; value: number; tolerance: number; unit: string }
  | { kind: "rubric" };

export const generatedQuestions = pgTable(
  "generated_questions",
  {
    id: id(),
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id").notNull(),
    position: integer("position").notNull(),
    type: text("type").$type<QuestionType>().notNull(),
    text: text("text").notNull(),
    context: text("context").notNull().default(""),
    competency: text("competency").notNull(),
    essential: boolean("essential").notNull().default(false),
    difficulty: integer("difficulty").notNull(),
    maxMarks: real("max_marks").notNull(),
    estimatedSeconds: integer("estimated_seconds").notNull(),
    jobRequirement: text("job_requirement").notNull().default(""),
    /* Server-only fields: never serialised to the client before submission. */
    answerKey: jsonb("answer_key").$type<AnswerKey>().notNull(),
    explanation: text("explanation").notNull().default(""),
    fingerprint: text("fingerprint").notNull(),
    normalizedText: text("normalized_text").notNull(),
    promptVersion: text("prompt_version").notNull().default(""),
    /** Set when the question was copied from the question bank for this attempt. */
    bankQuestionId: text("bank_question_id").references(() => bankQuestions.id, { onDelete: "set null" }),
    categorySlug: text("category_slug"),
    subcategorySlug: text("subcategory_slug"),
    userFlagged: boolean("user_flagged").notNull().default(false),
    userFlagReason: text("user_flag_reason"),
    flagResolvedAt: ts("flag_resolved_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("questions_attempt_idx").on(t.attemptId, t.position),
    index("questions_history_idx").on(t.userId, t.targetId, t.createdAt),
    index("questions_fingerprint_idx").on(t.userId, t.fingerprint),
    index("questions_bank_history_idx").on(t.userId, t.bankQuestionId),
  ],
);

export const questionOptions = pgTable(
  "question_options",
  {
    id: id(),
    questionId: text("question_id")
      .notNull()
      .references(() => generatedQuestions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
  },
  (t) => [index("options_question_idx").on(t.questionId, t.position)],
);

export type RubricCriterion = { criterion: string; points: number };

export const gradingRubrics = pgTable("grading_rubrics", {
  id: id(),
  questionId: text("question_id")
    .notNull()
    .unique()
    .references(() => generatedQuestions.id, { onDelete: "cascade" }),
  criteria: jsonb("criteria").$type<RubricCriterion[]>().notNull(),
  modelAnswer: text("model_answer").notNull().default(""),
});

export type AnswerValue = { optionIds?: string[]; bool?: boolean; number?: number | null; text?: string };
export type AnswerFeedback = { summary: string; criteria?: AnswerEvaluation["criteria"]; confidence?: "high" | "medium" | "low" };

export const userAnswers = pgTable(
  "user_answers",
  {
    id: id(),
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    questionId: text("question_id")
      .notNull()
      .references(() => generatedQuestions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answer: jsonb("answer").$type<AnswerValue>().notNull().default({}),
    savedAt: ts("saved_at").notNull().defaultNow(),
    awardedMarks: real("awarded_marks"),
    isCorrect: boolean("is_correct"),
    gradedBy: text("graded_by").$type<"deterministic" | "ai" | "admin">(),
    feedback: jsonb("feedback").$type<AnswerFeedback>(),
    disputeStatus: text("dispute_status").$type<"open" | "upheld" | "adjusted">(),
    disputeReason: text("dispute_reason"),
    disputeResolution: text("dispute_resolution"),
    disputedAt: ts("disputed_at"),
  },
  (t) => [uniqueIndex("answers_attempt_question_uq").on(t.attemptId, t.questionId), index("answers_user_idx").on(t.userId)],
);

export type ResultSummary = {
  totalMarks: number;
  awardedMarks: number;
  answered: number;
  questionCount: number;
  essentialFailures: string[];
  needsManualReview: number;
  avgDifficulty: number;
};

export const assessmentResults = pgTable(
  "assessment_results",
  {
    id: id(),
    attemptId: text("attempt_id")
      .notNull()
      .unique()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id").notNull(),
    stageKey: text("stage_key").$type<StageKey | "practice">().notNull(),
    score: real("score").notNull(),
    passed: boolean("passed").notNull(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    summary: jsonb("summary").$type<ResultSummary>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("results_user_idx").on(t.userId, t.createdAt)],
);

export const competencyScores = pgTable(
  "competency_scores",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id").notNull(),
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    stageKey: text("stage_key").notNull(),
    competency: text("competency").notNull(),
    awarded: real("awarded").notNull(),
    possible: real("possible").notNull(),
    percent: real("percent").notNull(),
    avgDifficulty: real("avg_difficulty").notNull().default(2),
    createdAt: createdAt(),
  },
  (t) => [index("comp_scores_user_target_idx").on(t.userId, t.targetId, t.createdAt), index("comp_scores_attempt_idx").on(t.attemptId)],
);

/* ───────────────────────────── Readiness & learning ───────────────────────────── */

export type ReadinessComponent = { key: string; label: string; weight: number; score: number | null; status: "complete" | "pending" };

export const readinessReports = pgTable(
  "readiness_reports",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id")
      .notNull()
      .references(() => targetRoles.id, { onDelete: "cascade" }),
    /** Null until every required stage has a valid completed assessment. */
    overallScore: real("overall_score"),
    /** Weighted score across completed components only; shown as provisional. */
    provisionalScore: real("provisional_score"),
    classification: text("classification"),
    components: jsonb("components").$type<ReadinessComponent[]>().notNull(),
    narrative: jsonb("narrative").$type<ReadinessNarrative>(),
    createdAt: createdAt(),
  },
  (t) => [index("readiness_user_target_idx").on(t.userId, t.targetId, t.createdAt)],
);

export const learningResources = pgTable("learning_resources", {
  id: id(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  provider: text("provider").notNull(),
  topics: jsonb("topics").$type<string[]>().notNull().default([]),
  verified: boolean("verified").notNull().default(true),
  createdAt: createdAt(),
});

export const learningRoadmaps = pgTable(
  "learning_roadmaps",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id")
      .notNull()
      .references(() => targetRoles.id, { onDelete: "cascade" }),
    hoursPerWeek: integer("hours_per_week").notNull(),
    summary: text("summary").notNull().default(""),
    weekThemes: jsonb("week_themes").$type<{ week: number; theme: string; milestone: string }[]>().notNull().default([]),
    status: text("status").$type<"active" | "archived">().notNull().default("active"),
    /** Set when new assessment evidence arrives after generation. */
    staleReason: text("stale_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("roadmaps_user_target_idx").on(t.userId, t.targetId)],
);

export const roadmapTasks = pgTable(
  "roadmap_tasks",
  {
    id: id(),
    roadmapId: text("roadmap_id")
      .notNull()
      .references(() => learningRoadmaps.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    week: integer("week").notNull(),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    type: text("type").$type<"learn" | "practice" | "mini_assessment" | "revision" | "interview" | "milestone">().notNull(),
    competency: text("competency").notNull().default(""),
    estimatedMinutes: integer("estimated_minutes").notNull().default(30),
    resourceId: text("resource_id").references(() => learningResources.id, { onDelete: "set null" }),
    status: text("status").$type<"todo" | "done" | "skipped">().notNull().default("todo"),
    completedAt: ts("completed_at"),
  },
  (t) => [index("roadmap_tasks_roadmap_idx").on(t.roadmapId, t.week, t.position), index("roadmap_tasks_user_idx").on(t.userId, t.completedAt)],
);

/* ───────────────────────────── Interview & coach ───────────────────────────── */

export const interviewSessions = pgTable(
  "interview_sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id").references(() => targetRoles.id, { onDelete: "set null" }),
    targetTitle: text("target_title").notNull(),
    type: text("type").notNull(),
    status: text("status").$type<"in_progress" | "completed">().notNull().default("in_progress"),
    questions: jsonb("questions").$type<InterviewQuestion[]>().notNull(),
    overallScore: real("overall_score"),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("interview_sessions_user_idx").on(t.userId, t.createdAt)],
);

export const interviewResponses = pgTable(
  "interview_responses",
  {
    id: id(),
    sessionId: text("session_id")
      .notNull()
      .references(() => interviewSessions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionIndex: integer("question_index").notNull(),
    answerText: text("answer_text").notNull(),
    inputMode: text("input_mode").$type<"text" | "voice_dictation">().notNull().default("text"),
    feedback: jsonb("feedback").$type<InterviewFeedback>(),
    score: real("score"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("interview_responses_uq").on(t.sessionId, t.questionIndex)],
);

export const coachConversations = pgTable(
  "coach_conversations",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New conversation"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("coach_conv_user_idx").on(t.userId, t.updatedAt)],
);

export const coachMessages = pgTable(
  "coach_messages",
  {
    id: id(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => coachConversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("coach_msg_conv_idx").on(t.conversationId, t.createdAt)],
);

/* ───────────────────────────── Motivation & notifications ───────────────────────────── */

export const achievements = pgTable("achievements", {
  id: id(),
  key: text("key").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  criteria: text("criteria").notNull(),
  icon: text("icon").notNull().default("award"),
  position: integer("position").notNull().default(0),
});

export const userAchievements = pgTable(
  "user_achievements",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementId: text("achievement_id")
      .notNull()
      .references(() => achievements.id, { onDelete: "cascade" }),
    evidence: text("evidence").notNull().default(""),
    awardedAt: ts("awarded_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })],
);

export type NotificationType =
  | "cv_analysis"
  | "assessment_generated"
  | "assessment_results"
  | "stage_unlocked"
  | "learning_reminder"
  | "roadmap_update"
  | "achievement"
  | "announcement"
  | "dispute";

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<NotificationType>().notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    href: text("href"),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const announcements = pgTable("announcements", {
  id: id(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

/* ───────────────────────────── Platform ───────────────────────────── */

export const aiGenerationLogs = pgTable(
  "ai_generation_logs",
  {
    id: id(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    task: text("task").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    estimatedCostUsd: real("estimated_cost_usd").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    status: text("status").$type<"ok" | "error">().notNull(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("ai_logs_created_idx").on(t.createdAt), index("ai_logs_user_idx").on(t.userId)],
);

export const usageLimits = pgTable(
  "usage_limits",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [uniqueIndex("usage_limits_uq").on(t.userId, t.key, t.windowStart)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

export const errorLogs = pgTable(
  "error_logs",
  {
    id: id(),
    source: text("source").notNull(),
    message: text("message").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("error_logs_created_idx").on(t.createdAt)],
);

export type JobType = "cv.parse" | "cv.analyze" | "attempt.generate" | "attempt.grade" | "roadmap.generate" | "target.match";

export const jobs = pgTable(
  "jobs",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<JobType>().notNull(),
    payload: jsonb("payload").$type<Record<string, string>>().notNull().default({}),
    status: text("status").$type<"queued" | "running" | "succeeded" | "failed">().notNull().default("queued"),
    stage: text("stage").notNull().default("Queued"),
    progress: integer("progress").notNull().default(0),
    /** Prevents duplicate concurrent work for the same entity. */
    dedupeKey: text("dedupe_key"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    lockedAt: ts("locked_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("jobs_status_idx").on(t.status, t.createdAt), index("jobs_user_idx").on(t.userId), index("jobs_dedupe_idx").on(t.dedupeKey)],
);

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── Question bank ───────────────────────────── */

export type BankKind = "concept" | "calculation" | "scenario" | "case" | "interview";
export type PracticeScope = {
  mode: "category" | "subcategory" | "random" | "weak";
  categorySlug?: string;
  subcategorySlug?: string;
  /** 1 beginner, 2 intermediate, 3 advanced; empty = mixed. */
  levels: (1 | 2 | 3)[];
  count: number;
  timed: boolean;
};

export const questionCategories = pgTable("question_categories", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  /** Broad lower-case phrases that select this whole category for a requirement or CV skill. */
  keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
  position: integer("position").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const questionSubcategories = pgTable(
  "question_subcategories",
  {
    id: id(),
    categoryId: text("category_id")
      .notNull()
      .references(() => questionCategories.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** Lower-case phrases used to match role requirements and CV skills to this topic. */
    keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
    position: integer("position").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("subcategories_category_idx").on(t.categoryId)],
);

export const bankQuestions = pgTable(
  "bank_questions",
  {
    id: id(),
    /** Stable identifier for seeded questions, so re-seeding is idempotent. Null for admin-created ones. */
    externalKey: text("external_key").unique(),
    categoryId: text("category_id")
      .notNull()
      .references(() => questionCategories.id, { onDelete: "restrict" }),
    subcategoryId: text("subcategory_id")
      .notNull()
      .references(() => questionSubcategories.id, { onDelete: "restrict" }),
    text: text("text").notNull(),
    /** Optional supporting material: a short case, table of figures or spreadsheet layout. */
    context: text("context").notNull().default(""),
    kind: text("kind").$type<BankKind>().notNull().default("concept"),
    /** 1 beginner, 2 intermediate, 3 advanced. */
    difficulty: integer("difficulty").notNull(),
    marks: real("marks").notNull().default(1),
    estimatedSeconds: integer("estimated_seconds").notNull().default(60),
    explanation: text("explanation").notNull(),
    fingerprint: text("fingerprint").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    source: text("source").$type<"seed" | "admin" | "import">().notNull().default("seed"),
    /** True once an administrator edited a seeded question; re-seeding then leaves it alone. */
    editedByAdmin: boolean("edited_by_admin").notNull().default(false),
    timesServed: integer("times_served").notNull().default(0),
    timesCorrect: integer("times_correct").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("bank_questions_pool_idx").on(t.categoryId, t.subcategoryId, t.difficulty, t.isActive),
    index("bank_questions_fingerprint_idx").on(t.fingerprint),
  ],
);

export const bankQuestionOptions = pgTable(
  "bank_question_options",
  {
    id: id(),
    questionId: text("question_id")
      .notNull()
      .references(() => bankQuestions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
  },
  (t) => [index("bank_options_question_idx").on(t.questionId, t.position)],
);

export const bankQuestionSkills = pgTable(
  "bank_question_skills",
  {
    questionId: text("question_id")
      .notNull()
      .references(() => bankQuestions.id, { onDelete: "cascade" }),
    skill: text("skill").notNull(),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.skill] }), index("bank_skills_skill_idx").on(t.skill)],
);

export const bankQuestionRoles = pgTable(
  "bank_question_roles",
  {
    questionId: text("question_id")
      .notNull()
      .references(() => bankQuestions.id, { onDelete: "cascade" }),
    jobRoleId: text("job_role_id")
      .notNull()
      .references(() => jobRoles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.jobRoleId] }), index("bank_roles_role_idx").on(t.jobRoleId)],
);

/** Running per-user, per-topic totals. Official (stage) and practice results are kept apart. */
export const userTopicPerformance = pgTable(
  "user_topic_performance",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    categorySlug: text("category_slug").notNull(),
    subcategorySlug: text("subcategory_slug").notNull(),
    officialQuestions: integer("official_questions").notNull().default(0),
    officialCorrect: integer("official_correct").notNull().default(0),
    practiceQuestions: integer("practice_questions").notNull().default(0),
    practiceCorrect: integer("practice_correct").notNull().default(0),
    lastAttemptAt: ts("last_attempt_at"),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("topic_performance_uq").on(t.userId, t.categorySlug, t.subcategorySlug)],
);

/* ───────────────────────────── Relations (for the query API) ───────────────────────────── */

export const cvsRelations = relations(cvs, ({ many }) => ({ versions: many(cvVersions) }));
export const cvVersionsRelations = relations(cvVersions, ({ one, many }) => ({
  cv: one(cvs, { fields: [cvVersions.cvId], references: [cvs.id] }),
  analyses: many(cvAnalyses),
}));
export const cvAnalysesRelations = relations(cvAnalyses, ({ one }) => ({
  version: one(cvVersions, { fields: [cvAnalyses.cvVersionId], references: [cvVersions.id] }),
}));
export const industriesRelations = relations(industries, ({ many }) => ({ roles: many(jobRoles) }));
export const jobRolesRelations = relations(jobRoles, ({ one, many }) => ({
  industry: one(industries, { fields: [jobRoles.industryId], references: [industries.id] }),
  requirements: many(roleRequirements),
}));
export const roleRequirementsRelations = relations(roleRequirements, ({ one }) => ({
  role: one(jobRoles, { fields: [roleRequirements.jobRoleId], references: [jobRoles.id] }),
}));
export const generatedQuestionsRelations = relations(generatedQuestions, ({ many, one }) => ({
  options: many(questionOptions),
  rubric: one(gradingRubrics, { fields: [generatedQuestions.id], references: [gradingRubrics.questionId] }),
}));
export const questionOptionsRelations = relations(questionOptions, ({ one }) => ({
  question: one(generatedQuestions, { fields: [questionOptions.questionId], references: [generatedQuestions.id] }),
}));
export const gradingRubricsRelations = relations(gradingRubrics, ({ one }) => ({
  question: one(generatedQuestions, { fields: [gradingRubrics.questionId], references: [generatedQuestions.id] }),
}));
export const roadmapsRelations = relations(learningRoadmaps, ({ many }) => ({ tasks: many(roadmapTasks) }));
export const roadmapTasksRelations = relations(roadmapTasks, ({ one }) => ({
  roadmap: one(learningRoadmaps, { fields: [roadmapTasks.roadmapId], references: [learningRoadmaps.id] }),
  resource: one(learningResources, { fields: [roadmapTasks.resourceId], references: [learningResources.id] }),
}));
export const interviewSessionsRelations = relations(interviewSessions, ({ many }) => ({ responses: many(interviewResponses) }));
export const interviewResponsesRelations = relations(interviewResponses, ({ one }) => ({
  session: one(interviewSessions, { fields: [interviewResponses.sessionId], references: [interviewSessions.id] }),
}));
export const coachConversationsRelations = relations(coachConversations, ({ many }) => ({ messages: many(coachMessages) }));
export const coachMessagesRelations = relations(coachMessages, ({ one }) => ({
  conversation: one(coachConversations, { fields: [coachMessages.conversationId], references: [coachConversations.id] }),
}));
