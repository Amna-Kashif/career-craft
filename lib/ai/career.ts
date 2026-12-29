import "server-only";
import { interviewFeedbackPrompt, interviewQuestionsPrompt, jdExtractionPrompt, readinessPrompt, recommendationsPrompt, roadmapPrompt, skillMatchPrompt } from "@/prompts/career";
import { profileDigest } from "@/lib/cv/extract";
import { runStructured } from "./provider";
import { redactPii, untrusted } from "./sanitize";
import {
  interviewFeedbackSchema,
  interviewQuestionsSchema,
  jdExtractionSchema,
  readinessNarrativeSchema,
  roadmapSchema,
  roleRecommendationsSchema,
  skillMatchSchema,
  type CvProfile,
  type InterviewType,
} from "./schemas";

/* ── Job description extraction ── */
export async function extractJobDescription(text: string, userId: string) {
  const redacted = redactPii(text);
  return runStructured({
    task: "jd.extract",
    promptVersion: jdExtractionPrompt.version,
    instructions: jdExtractionPrompt.instructions,
    prompt: `Extract the requirements from this job description.\n\n${untrusted("job_description", redacted, 14_000)}`,
    schema: jdExtractionSchema,
    userId,
    maxOutputTokens: 2500,
    temperature: 0,
    mockInput: { text: redacted },
  });
}

/* ── Skill matching ── */
export type MatchRequirement = { id: string; name: string; kind: string; importance: string };

export async function matchSkills(input: { profile: CvProfile; requirements: MatchRequirement[]; roleTitle: string; userId: string }) {
  const result = await runStructured({
    task: "skill.match",
    promptVersion: skillMatchPrompt.version,
    instructions: skillMatchPrompt.instructions,
    prompt: `Role: ${input.roleTitle}\nRequirements (JSON):\n${JSON.stringify(input.requirements.map((r) => ({ requirementId: r.id, name: r.name, kind: r.kind, importance: r.importance })))}\n\n${untrusted("confirmed_profile_json", JSON.stringify(input.profile))}`,
    schema: skillMatchSchema,
    userId: input.userId,
    maxOutputTokens: 3500,
    temperature: 0,
    mockInput: { requirements: input.requirements, profile: input.profile },
  });
  // Every requirement gets exactly one verdict; anything the model skipped is "not verifiable", never "missing".
  const byId = new Map(result.items.map((i) => [i.requirementId, i]));
  return {
    summary: result.summary,
    items: input.requirements.map((r) => {
      const hit = byId.get(r.id);
      return { requirementId: r.id, status: hit?.status ?? ("not_verifiable" as const), evidence: hit?.evidence ?? "Not assessed from the CV." };
    }),
  };
}

/* ── Readiness narrative ── */
export async function writeReadinessNarrative(facts: Record<string, unknown>, userId: string) {
  return runStructured({
    task: "readiness.report",
    promptVersion: readinessPrompt.version,
    instructions: readinessPrompt.instructions,
    prompt: `Computed facts (JSON). Write the narrative from these facts only.\n${JSON.stringify(facts)}`,
    schema: readinessNarrativeSchema,
    userId,
    maxOutputTokens: 1800,
    temperature: 0.3,
    mockInput: facts,
  });
}

/* ── Learning roadmap ── */
export type RoadmapInput = {
  roleTitle: string;
  hoursPerWeek: number;
  competencies: { name: string; essential: boolean; required: number; measured: number | null; category: string }[];
  cvGaps: string[];
  completedTasks: string[];
  resources: { id: string; title: string; topics: string[] }[];
  nextStage: string | null;
  userId: string;
};

export async function generateRoadmapPlan(input: RoadmapInput) {
  const { userId, ...facts } = input;
  const plan = await runStructured({
    task: "roadmap.generate",
    promptVersion: roadmapPrompt.version,
    instructions: roadmapPrompt.instructions,
    prompt: `Planning input (JSON):\n${JSON.stringify(facts)}`,
    schema: roadmapSchema,
    userId,
    maxOutputTokens: 6000,
    temperature: 0.4,
    mockInput: facts,
  });
  const validResources = new Set(input.resources.map((r) => r.id));
  const validCompetencies = new Set(input.competencies.map((c) => c.name));
  const budget = input.hoursPerWeek * 60;
  return {
    summary: plan.summary,
    weeks: plan.weeks
      .filter((w) => w.tasks.length > 0)
      .sort((a, b) => a.week - b.week)
      .map((w, i) => {
        // Enforce the study-time budget and strip anything that is not a verified catalogue resource.
        let used = 0;
        const tasks = w.tasks
          .map((t) => ({ ...t, resourceId: validResources.has(t.resourceId) ? t.resourceId : "", competency: validCompetencies.has(t.competency) ? t.competency : "" }))
          .filter((t) => {
            if (used + t.estimatedMinutes > budget * 1.1 && used > 0) return false;
            used += t.estimatedMinutes;
            return true;
          });
        return { ...w, week: i + 1, tasks };
      }),
  };
}

/* ── Interview studio ── */
export async function generateInterviewQuestions(input: { type: InterviewType; count: number; roleTitle: string; requirements: string[]; profile: CvProfile | null; previouslyAsked: string[]; userId: string }) {
  const { questions } = await runStructured({
    task: "interview.questions",
    promptVersion: interviewQuestionsPrompt.version,
    instructions: interviewQuestionsPrompt.instructions,
    prompt: `Interview type: ${input.type}\nNumber of questions: ${input.count}\nTarget role: ${input.roleTitle}\nRole requirements: ${input.requirements.join("; ") || "not specified"}\nPreviously asked (avoid): ${JSON.stringify(input.previouslyAsked.slice(0, 30))}\n\n${untrusted("candidate_profile_summary", profileDigest(input.profile))}`,
    schema: interviewQuestionsSchema,
    userId: input.userId,
    maxOutputTokens: 2500,
    temperature: 0.8,
    mockInput: { type: input.type, count: input.count, roleTitle: input.roleTitle },
  });
  return questions.slice(0, input.count);
}

export async function evaluateInterviewAnswer(input: { question: string; category: string; whatGoodLooksLike: string; roleTitle: string; answer: string; userId: string }) {
  return runStructured({
    task: "interview.feedback",
    promptVersion: interviewFeedbackPrompt.version,
    instructions: interviewFeedbackPrompt.instructions,
    prompt: `Target role: ${input.roleTitle}\nQuestion category: ${input.category}\nQuestion: ${input.question}\nWhat a strong answer contains: ${input.whatGoodLooksLike}\n\n${untrusted("candidate_answer", input.answer, 6000)}`,
    schema: interviewFeedbackSchema,
    userId: input.userId,
    maxOutputTokens: 2500,
    temperature: 0.3,
    mockInput: { answer: input.answer, category: input.category },
  });
}

/* ── Career recommendations ── */
export async function recommendRoles(input: {
  profile: CvProfile;
  interests: string;
  preferences: string;
  measured: { competency: string; percent: number }[];
  library: { slug: string; title: string; industry: string; requirements: string[] }[];
  currentTargetSlug: string | null;
  userId: string;
}) {
  const { recommendations } = await runStructured({
    task: "role.recommend",
    promptVersion: recommendationsPrompt.version,
    instructions: recommendationsPrompt.instructions,
    prompt: `Role library (JSON): ${JSON.stringify(input.library)}\nCurrent target role slug (exclude): ${input.currentTargetSlug ?? "none"}\nMeasured competency results: ${JSON.stringify(input.measured)}\n\n${untrusted("stated_interests", `${input.interests}\n${input.preferences}`, 2000)}\n\n${untrusted("confirmed_profile_json", JSON.stringify(input.profile))}`,
    schema: roleRecommendationsSchema,
    userId: input.userId,
    maxOutputTokens: 2500,
    temperature: 0.4,
    mockInput: { slugs: input.library.map((l) => l.slug), exclude: input.currentTargetSlug },
  });
  const valid = new Set(input.library.map((l) => l.slug));
  return recommendations.filter((r) => valid.has(r.roleSlug) && r.roleSlug !== input.currentTargetSlug);
}
