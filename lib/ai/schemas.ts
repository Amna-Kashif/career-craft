import { z } from "zod";

/* Shared structured-output contracts. Every AI response is parsed against one of these. */

const s = (max = 2000) => z.string().max(max);
const list = (max = 40, len = 300) => z.array(z.string().max(len)).max(max);

export const cvProfileSchema = z.object({
  summary: s(1500),
  education: z
    .array(z.object({ institution: s(200), degree: s(200), field: s(200), startDate: s(40), endDate: s(40), details: s(600) }))
    .max(12),
  experience: z
    .array(
      z.object({
        title: s(200),
        organization: s(200),
        kind: z.enum(["employment", "internship", "freelance", "volunteer"]),
        startDate: s(40),
        endDate: s(40),
        bullets: list(14, 500),
      }),
    )
    .max(20),
  technicalSkills: list(60, 80),
  softSkills: list(30, 80),
  tools: list(60, 80),
  certifications: z.array(z.object({ name: s(200), issuer: s(200), date: s(40) })).max(20),
  projects: z.array(z.object({ name: s(200), description: s(800), technologies: list(20, 60) })).max(15),
  languages: list(15, 60),
  achievements: list(20, 400),
});
export type CvProfile = z.infer<typeof cvProfileSchema>;

export const emptyCvProfile: CvProfile = {
  summary: "",
  education: [],
  experience: [],
  technicalSkills: [],
  softSkills: [],
  tools: [],
  certifications: [],
  projects: [],
  languages: [],
  achievements: [],
};

const scored = z.object({ score: z.number().min(0).max(100), reason: s(700) });

export const cvAnalysisSchema = z.object({
  quality: scored,
  ats: scored,
  roleRelevance: scored,
  experienceRelevance: scored,
  educationRelevance: scored,
  strengths: list(8, 400),
  weaknesses: list(8, 400),
  missingSkills: list(15, 120),
  missingKeywords: list(20, 80),
  formattingRecommendations: list(8, 400),
  improvementSuggestions: list(10, 500),
});
export type CvAnalysis = z.infer<typeof cvAnalysisSchema>;

export const jdExtractionSchema = z.object({
  jobTitle: s(200),
  seniority: z.enum(["intern", "entry", "junior", "mid", "senior", "lead", "unspecified"]),
  requiredSkills: list(25, 120),
  preferredSkills: list(20, 120),
  requiredTools: list(20, 80),
  requiredExperience: s(400),
  educationRequirements: s(400),
  responsibilities: list(15, 400),
  assessmentTopics: list(15, 120),
});
export type JdExtraction = z.infer<typeof jdExtractionSchema>;

export const matchStatus = z.enum(["matched", "partial", "missing", "not_verifiable"]);
export type MatchStatus = z.infer<typeof matchStatus>;

export const skillMatchSchema = z.object({
  items: z
    .array(
      z.object({
        requirementId: s(80),
        status: matchStatus,
        evidence: s(500),
      }),
    )
    .max(60),
  summary: s(900),
});
export type SkillMatch = z.infer<typeof skillMatchSchema>;

export const questionTypes = [
  "mcq_single",
  "mcq_multi",
  "true_false",
  "scenario",
  "short_answer",
  "numerical",
  "case_study",
  "practical_task",
  "problem_solving",
  "code_reading",
] as const;
export type QuestionType = (typeof questionTypes)[number];

export const OBJECTIVE_TYPES: QuestionType[] = ["mcq_single", "mcq_multi", "true_false", "numerical"];
export const isObjective = (t: QuestionType) => OBJECTIVE_TYPES.includes(t);

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  mcq_single: "Single answer",
  mcq_multi: "Multiple answers",
  true_false: "True or false",
  scenario: "Scenario",
  short_answer: "Short answer",
  numerical: "Numerical",
  case_study: "Case study",
  practical_task: "Practical task",
  problem_solving: "Problem solving",
  code_reading: "Code reading",
};

export const generatedQuestionSchema = z.object({
  slot: z.number().int().min(0),
  type: z.enum(questionTypes),
  text: s(1800),
  /** Supporting material: case narrative, data table (plain text) or code to read. Empty when not needed. */
  context: s(3500),
  competency: s(120),
  difficulty: z.number().int().min(1).max(5),
  jobRequirement: s(300),
  estimatedSeconds: z.number().int().min(20).max(1800),
  maxMarks: z.number().int().min(1).max(20),
  /** MCQ only. Empty for other types. */
  options: z.array(s(500)).max(6),
  /** Indexes into options for MCQ types. Empty otherwise. */
  correctOptionIndexes: z.array(z.number().int().min(0).max(5)).max(6),
  /** true_false only; ignored otherwise. */
  correctBoolean: z.boolean(),
  /** numerical only; ignored otherwise. */
  numericAnswer: z.number(),
  /** Absolute tolerance for numerical answers. */
  numericTolerance: z.number().min(0),
  numericUnit: s(40),
  /** Written types: explicit scoring criteria whose points sum to maxMarks. Empty for objective types. */
  rubric: z.array(z.object({ criterion: s(400), points: z.number().min(0.5).max(20) })).max(6),
  modelAnswer: s(2500),
  explanation: s(1500),
});
export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;

export const questionBatchSchema = z.object({ questions: z.array(generatedQuestionSchema).max(30) });

export const questionReviewSchema = z.object({
  reviews: z
    .array(
      z.object({
        slot: z.number().int().min(0),
        clear: z.boolean(),
        issue: s(400),
        /** Reviewer's independent answer: option indexes for MCQ. */
        solvedOptionIndexes: z.array(z.number().int().min(0).max(5)).max(6),
        solvedBoolean: z.boolean(),
        solvedNumeric: z.number(),
        /** False when the reviewer could not determine a single defensible answer. */
        confident: z.boolean(),
      }),
    )
    .max(30),
});
export type QuestionReview = z.infer<typeof questionReviewSchema>["reviews"][number];

export const answerEvaluationSchema = z.object({
  evaluations: z
    .array(
      z.object({
        questionId: s(80),
        criteria: z.array(z.object({ criterion: s(400), awarded: z.number().min(0), max: z.number().min(0), evidence: s(500) })).max(6),
        feedback: s(1200),
        confidence: z.enum(["high", "medium", "low"]),
      }),
    )
    .max(30),
});
export type AnswerEvaluation = z.infer<typeof answerEvaluationSchema>["evaluations"][number];

export const readinessNarrativeSchema = z.object({
  headline: s(240),
  summary: s(1400),
  strengths: list(6, 400),
  risks: list(6, 400),
  nextSteps: list(6, 400),
});
export type ReadinessNarrative = z.infer<typeof readinessNarrativeSchema>;

export const roadmapSchema = z.object({
  summary: s(900),
  weeks: z
    .array(
      z.object({
        week: z.number().int().min(1).max(16),
        theme: s(200),
        milestone: s(300),
        tasks: z
          .array(
            z.object({
              title: s(200),
              description: s(700),
              type: z.enum(["learn", "practice", "mini_assessment", "revision", "interview", "milestone"]),
              competency: s(120),
              estimatedMinutes: z.number().int().min(10).max(600),
              /** Id of a verified resource from the provided catalogue, or empty string. Never a URL. */
              resourceId: s(80),
            }),
          )
          .max(10),
      }),
    )
    .max(16),
});
export type RoadmapPlan = z.infer<typeof roadmapSchema>;

export const interviewTypes = ["hr", "technical", "behavioral", "role_specific", "situational", "mock_final"] as const;
export type InterviewType = (typeof interviewTypes)[number];
export const INTERVIEW_TYPE_LABEL: Record<InterviewType, string> = {
  hr: "HR interview",
  technical: "Technical interview",
  behavioral: "Behavioral interview",
  role_specific: "Role-specific interview",
  situational: "Situational interview",
  mock_final: "Mock final interview",
};

export const interviewQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        question: s(600),
        category: z.enum(["hr", "technical", "behavioral", "role_specific", "situational"]),
        focus: s(200),
        whatGoodLooksLike: s(600),
      }),
    )
    .min(1)
    .max(10),
});
export type InterviewQuestion = z.infer<typeof interviewQuestionsSchema>["questions"][number];

const dim = z.object({ score: z.number().min(0).max(10), note: s(400) });
export const interviewFeedbackSchema = z.object({
  relevance: dim,
  clarity: dim,
  completeness: dim,
  technicalAccuracy: dim,
  structure: dim,
  examples: dim,
  /** Behavioral answers only: which STAR elements are present. All false + empty note when not applicable. */
  star: z.object({ applicable: z.boolean(), situation: z.boolean(), task: z.boolean(), action: z.boolean(), result: z.boolean(), note: s(500) }),
  strengths: list(5, 300),
  improvements: list(5, 300),
  improvedAnswer: s(2200),
});
export type InterviewFeedback = z.infer<typeof interviewFeedbackSchema>;

export const cvSuggestionsSchema = z.object({
  suggestions: z
    .array(
      z.object({
        kind: z.enum(["summary", "bullet", "keyword", "achievement_prompt"]),
        /** For kind=bullet: index into experience[] and bullets[]. -1 otherwise. */
        experienceIndex: z.number().int().min(-1).max(40),
        bulletIndex: z.number().int().min(-1).max(40),
        original: s(1500),
        suggested: s(1500),
        rationale: s(500),
        /** A factual question the user must answer before this can be applied (e.g. a missing metric). Empty when none. */
        needsUserInput: s(400),
      }),
    )
    .max(25),
});
export type CvSuggestion = z.infer<typeof cvSuggestionsSchema>["suggestions"][number];

export const roleRecommendationsSchema = z.object({
  recommendations: z
    .array(
      z.object({
        roleSlug: s(120),
        why: s(600),
        transferableSkills: list(8, 120),
        gaps: list(8, 120),
        preparationEffort: z.enum(["low", "moderate", "substantial"]),
        estimatedWeeks: z.number().int().min(1).max(52),
      }),
    )
    .max(6),
});
export type RoleRecommendation = z.infer<typeof roleRecommendationsSchema>["recommendations"][number];

export const ocrSchema = z.object({ text: z.string().max(60_000) });
