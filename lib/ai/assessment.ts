import "server-only";
import { embedMany } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { answerEvaluationPrompt, questionGenerationPrompt, questionReviewPrompt } from "@/prompts/assessment";
import { env } from "@/lib/env";
import { cosine } from "./duplicate-detection";
import { runStructured } from "./provider";
import { untrusted } from "./sanitize";
import { answerEvaluationSchema, questionBatchSchema, questionReviewSchema, type GeneratedQuestion } from "./schemas";

export const QUESTION_PROMPT_VERSION = questionGenerationPrompt.version;

export type GenerationContext = {
  roleTitle: string;
  requirements: { name: string; essential: boolean; kind: string }[];
  stageTitle: string;
  stageObjectives: string[];
  experienceLevel: string | null;
  language: string;
  profileDigest: string;
  slots: { slot: number; competency: string; type: string; difficulty: number; marks: number }[];
  avoid: string[];
  userId: string;
};

/* ── Question generation ── */
export async function generateQuestionBatch(ctx: GenerationContext): Promise<GeneratedQuestion[]> {
  const { questions } = await runStructured({
    task: "question.generate",
    promptVersion: questionGenerationPrompt.version,
    instructions: questionGenerationPrompt.instructions,
    prompt: [
      `Target role: ${ctx.roleTitle}`,
      `Role requirements: ${ctx.requirements.map((r) => `${r.name}${r.essential ? " (essential)" : ""}`).join("; ")}`,
      `Stage: ${ctx.stageTitle}`,
      `Stage objectives: ${ctx.stageObjectives.join("; ")}`,
      `Candidate experience level: ${ctx.experienceLevel ?? "not stated"}`,
      `Write the questions in: ${ctx.language}`,
      `Blueprint (JSON, "marks" = maxMarks): ${JSON.stringify(ctx.slots)}`,
      `Recently used questions to avoid (JSON): ${JSON.stringify(ctx.avoid.map((t) => t.slice(0, 220)))}`,
      untrusted("candidate_profile_summary", ctx.profileDigest, 3000),
    ].join("\n\n"),
    schema: questionBatchSchema,
    userId: ctx.userId,
    maxOutputTokens: Math.min(16_000, 1200 + ctx.slots.length * 900),
    temperature: 0.9,
    timeoutMs: Math.max(env.ai.timeoutMs, 150_000),
    mockInput: { slots: ctx.slots },
  });
  return questions;
}

/* ── Question quality validation (independent solve, answer keys withheld) ── */
export async function reviewQuestionBatch(questions: GeneratedQuestion[], userId: string) {
  if (questions.length === 0) return [];
  const blind = questions.map((q) => ({ slot: q.slot, type: q.type, text: q.text, context: q.context, options: q.options }));
  const { reviews } = await runStructured({
    task: "question.review",
    promptVersion: questionReviewPrompt.version,
    instructions: questionReviewPrompt.instructions,
    prompt: `Questions to review (JSON):\n${JSON.stringify(blind)}`,
    schema: questionReviewSchema,
    userId,
    maxOutputTokens: Math.min(8000, 800 + questions.length * 350),
    temperature: 0,
    timeoutMs: Math.max(env.ai.timeoutMs, 120_000),
    mockInput: { questions },
  });
  return reviews;
}

/* ── Optional embedding-based semantic duplicate check ── */
export const embeddingsAvailable = () => Boolean(env.ai.openaiKey && env.ai.embeddingModel);

/** Returns, for each candidate, the highest cosine similarity to any prior text. Null when embeddings are not configured or fail. */
export async function semanticMaxSimilarity(candidates: string[], prior: string[]): Promise<number[] | null> {
  if (!embeddingsAvailable() || candidates.length === 0 || prior.length === 0) return null;
  try {
    const model = createOpenAI({ apiKey: env.ai.openaiKey }).embedding(env.ai.embeddingModel!);
    const { embeddings } = await embedMany({ model, values: [...candidates, ...prior], maxRetries: 1 });
    const cand = embeddings.slice(0, candidates.length);
    const hist = embeddings.slice(candidates.length);
    return cand.map((c) => hist.reduce((best, h) => Math.max(best, cosine(c, h)), 0));
  } catch (e) {
    console.error("[ai] embedding similarity failed; continuing with lexical detection", e);
    return null;
  }
}

/* ── Written answer evaluation ── */
export type EvaluationItem = {
  questionId: string;
  type: string;
  question: string;
  context: string;
  rubric: { criterion: string; points: number }[];
  modelAnswer: string;
  answer: string;
};

export async function evaluateWrittenAnswers(items: EvaluationItem[], userId: string) {
  const out = new Map<string, (typeof answerEvaluationSchema)["_output"]["evaluations"][number]>();
  // Small batches keep each grading call focused and bounded.
  for (let i = 0; i < items.length; i += 4) {
    const batch = items.slice(i, i + 4);
    const { evaluations } = await runStructured({
      task: "answer.evaluate",
      promptVersion: answerEvaluationPrompt.version,
      instructions: answerEvaluationPrompt.instructions,
      prompt: batch
        .map(
          (it) =>
            `### Item\nquestionId: ${it.questionId}\nType: ${it.type}\nQuestion: ${it.question}\n${it.context ? `Context: ${it.context}\n` : ""}Rubric (JSON): ${JSON.stringify(it.rubric)}\nModel answer: ${it.modelAnswer}\n${untrusted("candidate_answer", it.answer, 5000)}`,
        )
        .join("\n\n"),
      schema: answerEvaluationSchema,
      userId,
      maxOutputTokens: 3500,
      temperature: 0,
      mockInput: { items: batch },
    });
    for (const ev of evaluations) out.set(ev.questionId, ev);
  }
  return out;
}
