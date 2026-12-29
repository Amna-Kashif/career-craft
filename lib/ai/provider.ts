import "server-only";
import { generateText, Output, streamText, type LanguageModel } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { z } from "zod";
import { db } from "@/lib/db";
import { aiGenerationLogs, errorLogs } from "@/lib/db/schema";
import { env, type AiProviderName } from "@/lib/env";
import { getSetting } from "@/lib/settings";

export type AiTask =
  | "cv.parse"
  | "cv.ocr"
  | "cv.analyze"
  | "jd.extract"
  | "skill.match"
  | "question.generate"
  | "question.review"
  | "answer.evaluate"
  | "readiness.report"
  | "roadmap.generate"
  | "interview.questions"
  | "interview.feedback"
  | "coach.chat"
  | "cv.improve"
  | "role.recommend";

/** Raised whenever AI output cannot be produced. Callers surface `userMessage` and offer a retry. */
export class AiUnavailableError extends Error {
  userMessage: string;
  constructor(userMessage: string, cause?: unknown) {
    super(userMessage);
    this.userMessage = userMessage;
    this.cause = cause;
  }
}

export const AI_NOT_CONFIGURED =
  "AI features are not configured on this server yet. An administrator needs to set an AI provider API key.";
export const AI_RETRY = "The AI service could not complete this request. Nothing was lost — please try again in a moment.";

const DEFAULT_MODELS: Record<Exclude<AiProviderName, "mock">, string> = {
  anthropic: "claude-sonnet-5-5",
  openai: "gpt-4.1",
};

export function aiStatus() {
  return { configured: env.ai.provider !== null, provider: env.ai.provider, mock: env.ai.provider === "mock" };
}

async function resolveModelName(provider: Exclude<AiProviderName, "mock">, isFallback: boolean) {
  if (isFallback) return env.ai.fallbackModel ?? DEFAULT_MODELS[provider];
  const override = (await getSetting("aiOverrides")).model;
  return override || env.ai.model || DEFAULT_MODELS[provider];
}

function buildModel(provider: Exclude<AiProviderName, "mock">, modelName: string): LanguageModel {
  if (provider === "anthropic") return createAnthropic({ apiKey: env.ai.anthropicKey })(modelName);
  return createOpenAI({ apiKey: env.ai.openaiKey })(modelName);
}

function providerChain(): Exclude<AiProviderName, "mock">[] {
  const chain: Exclude<AiProviderName, "mock">[] = [];
  if (env.ai.provider && env.ai.provider !== "mock") chain.push(env.ai.provider);
  const fb = env.ai.fallbackProvider;
  if (fb && fb !== "mock" && !chain.includes(fb)) {
    if ((fb === "anthropic" && env.ai.anthropicKey) || (fb === "openai" && env.ai.openaiKey)) chain.push(fb);
  }
  return chain;
}

function estimateCost(inputTokens: number, outputTokens: number) {
  return (inputTokens * env.ai.inputCostPerMTok + outputTokens * env.ai.outputCostPerMTok) / 1_000_000;
}

async function logCall(row: typeof aiGenerationLogs.$inferInsert) {
  try {
    await db.insert(aiGenerationLogs).values(row);
    if (row.status === "error") {
      await db.insert(errorLogs).values({ source: `ai:${row.task}`, message: row.error ?? "AI error", meta: { provider: row.provider, model: row.model } });
    }
  } catch (e) {
    console.error("[ai] failed to write generation log", e);
  }
}

const errText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 600);

export type StructuredRequest<T> = {
  task: AiTask;
  promptVersion: string;
  /** Trusted system instructions. */
  instructions: string;
  /** User-turn content. Untrusted material must already be wrapped with `untrusted()`. */
  prompt: string;
  schema: z.ZodType<T>;
  userId?: string | null;
  maxOutputTokens?: number;
  timeoutMs?: number;
  temperature?: number;
  /** Structured input for the test-only mock provider. Ignored by real providers. */
  mockInput?: unknown;
  /** Optional file for providers that can read documents (used for OCR). */
  file?: { data: Uint8Array; mediaType: string };
};

/**
 * Single entry point for structured AI output: timeout, bounded retries, optional provider
 * fallback, schema validation, usage + cost logging.
 */
export async function runStructured<T>(req: StructuredRequest<T>): Promise<T> {
  if (env.ai.provider === null) throw new AiUnavailableError(AI_NOT_CONFIGURED);

  if (env.ai.provider === "mock") {
    const started = Date.now();
    const { mockStructured } = await import("./mock");
    try {
      const parsed = req.schema.parse(await mockStructured(req.task, req.mockInput));
      await logCall({ userId: req.userId ?? null, task: req.task, provider: "mock", model: "mock", promptVersion: req.promptVersion, latencyMs: Date.now() - started, status: "ok" });
      return parsed;
    } catch (e) {
      await logCall({ userId: req.userId ?? null, task: req.task, provider: "mock", model: "mock", promptVersion: req.promptVersion, latencyMs: Date.now() - started, status: "error", error: errText(e) });
      throw new AiUnavailableError(AI_RETRY, e);
    }
  }

  let lastError: unknown;
  const chain = providerChain();
  for (let p = 0; p < chain.length; p++) {
    const provider = chain[p];
    const modelName = await resolveModelName(provider, p > 0);
    // One extra attempt per provider covers malformed/invalid structured output;
    // transient HTTP errors are retried inside the SDK (maxRetries).
    for (let attempt = 0; attempt < 2; attempt++) {
      const started = Date.now();
      try {
        const result = await generateText({
          model: buildModel(provider, modelName),
          instructions: req.instructions,
          messages: [
            {
              role: "user",
              content: req.file
                ? [
                    { type: "text", text: req.prompt },
                    { type: "file", data: req.file.data, mediaType: req.file.mediaType },
                  ]
                : req.prompt,
            },
          ],
          output: Output.object({ schema: req.schema }),
          maxOutputTokens: req.maxOutputTokens ?? 4000,
          temperature: req.temperature,
          maxRetries: 2,
          timeout: req.timeoutMs ?? env.ai.timeoutMs,
        });
        const parsed = req.schema.parse(result.output);
        const inputTokens = result.usage?.inputTokens ?? 0;
        const outputTokens = result.usage?.outputTokens ?? 0;
        await logCall({
          userId: req.userId ?? null,
          task: req.task,
          provider,
          model: modelName,
          promptVersion: req.promptVersion,
          inputTokens,
          outputTokens,
          estimatedCostUsd: estimateCost(inputTokens, outputTokens),
          latencyMs: Date.now() - started,
          status: "ok",
        });
        return parsed;
      } catch (e) {
        lastError = e;
        await logCall({
          userId: req.userId ?? null,
          task: req.task,
          provider,
          model: modelName,
          promptVersion: req.promptVersion,
          latencyMs: Date.now() - started,
          status: "error",
          error: errText(e),
        });
        const name = e instanceof Error ? e.name : "";
        const retryable = /NoObjectGenerated|NoOutputGenerated|TypeValidation|JSONParse|ZodError/i.test(name);
        if (!retryable) break; // auth, quota, timeout: move to the fallback provider if there is one
      }
    }
  }
  throw new AiUnavailableError(AI_RETRY, lastError);
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

/** Streaming text for the career coach. Returns a text stream and logs usage when it finishes. */
export async function streamChat(opts: {
  task: AiTask;
  promptVersion: string;
  instructions: string;
  messages: ChatTurn[];
  userId: string;
  onFinish: (fullText: string) => Promise<void>;
  mockInput?: unknown;
}): Promise<ReadableStream<Uint8Array>> {
  if (env.ai.provider === null) throw new AiUnavailableError(AI_NOT_CONFIGURED);
  const encoder = new TextEncoder();

  if (env.ai.provider === "mock") {
    const { mockChat } = await import("./mock");
    const text = mockChat(opts.messages, opts.mockInput);
    await logCall({ userId: opts.userId, task: opts.task, provider: "mock", model: "mock", promptVersion: opts.promptVersion, status: "ok" });
    return new ReadableStream({
      async start(controller) {
        for (const chunk of text.match(/[\s\S]{1,40}(\s|$)/g) ?? [text]) controller.enqueue(encoder.encode(chunk));
        await opts.onFinish(text);
        controller.close();
      },
    });
  }

  const provider = providerChain()[0];
  const modelName = await resolveModelName(provider, false);
  const started = Date.now();
  const result = streamText({
    model: buildModel(provider, modelName),
    instructions: opts.instructions,
    messages: opts.messages,
    maxOutputTokens: 1200,
    maxRetries: 1,
    timeout: env.ai.timeoutMs,
    onError: async ({ error }) => {
      await logCall({ userId: opts.userId, task: opts.task, provider, model: modelName, promptVersion: opts.promptVersion, latencyMs: Date.now() - started, status: "error", error: errText(error) });
    },
  });

  return new ReadableStream({
    async start(controller) {
      let full = "";
      try {
        for await (const delta of result.textStream) {
          full += delta;
          controller.enqueue(encoder.encode(delta));
        }
        if (!full.trim()) throw new Error("Empty response");
        const usage = await result.usage;
        const inputTokens = usage?.inputTokens ?? 0;
        const outputTokens = usage?.outputTokens ?? 0;
        await logCall({
          userId: opts.userId,
          task: opts.task,
          provider,
          model: modelName,
          promptVersion: opts.promptVersion,
          inputTokens,
          outputTokens,
          estimatedCostUsd: estimateCost(inputTokens, outputTokens),
          latencyMs: Date.now() - started,
          status: "ok",
        });
        await opts.onFinish(full);
      } catch {
        controller.enqueue(encoder.encode(full ? "\n\n[The response was interrupted. Please try again.]" : `[[error]]${AI_RETRY}`));
      } finally {
        controller.close();
      }
    },
  });
}
