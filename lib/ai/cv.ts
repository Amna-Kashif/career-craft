import "server-only";
import { cvAnalysisPrompt, cvImprovePrompt, cvOcrPrompt, cvParsePrompt } from "@/prompts/cv";
import { env } from "@/lib/env";
import { runStructured } from "./provider";
import { redactPii, untrusted } from "./sanitize";
import { cvAnalysisSchema, cvProfileSchema, cvSuggestionsSchema, ocrSchema, type CvProfile } from "./schemas";

export type RoleContext = { title: string; requirements: { name: string; importance: string; kind: string }[] } | null;

const roleBlock = (role: RoleContext) =>
  role
    ? `Target role: ${role.title}\nRequirements:\n${role.requirements.map((r) => `- ${r.name} (${r.importance}, ${r.kind})`).join("\n")}`
    : "Target role: not selected yet.";

/* ── CV parsing ── */
export async function parseCvText(text: string, userId: string): Promise<CvProfile> {
  const redacted = redactPii(text);
  return runStructured({
    task: "cv.parse",
    promptVersion: cvParsePrompt.version,
    instructions: cvParsePrompt.instructions,
    prompt: `Extract the structured profile from this CV.\n\n${untrusted("cv_text", redacted)}`,
    schema: cvProfileSchema,
    userId,
    maxOutputTokens: 6000,
    temperature: 0,
    mockInput: { text: redacted },
  });
}

export const ocrAvailable = () => env.ai.ocr && env.ai.provider !== null && env.ai.provider !== "mock";

/** OCR for scanned PDFs, using the configured AI provider's document understanding. Opt-in via OCR_PROVIDER=ai. */
export async function ocrPdf(bytes: Uint8Array, userId: string): Promise<string> {
  const { text } = await runStructured({
    task: "cv.ocr",
    promptVersion: cvOcrPrompt.version,
    instructions: cvOcrPrompt.instructions,
    prompt: "Transcribe the text of the attached scanned CV.",
    schema: ocrSchema,
    userId,
    maxOutputTokens: 8000,
    temperature: 0,
    file: { data: bytes, mediaType: "application/pdf" },
    mockInput: {},
  });
  return redactPii(text);
}

/* ── CV analysis ── */
export async function analyzeCv(input: { profile: CvProfile; text: string; role: RoleContext; userId: string }) {
  return runStructured({
    task: "cv.analyze",
    promptVersion: cvAnalysisPrompt.version,
    instructions: cvAnalysisPrompt.instructions,
    prompt: `${roleBlock(input.role)}\n\n${untrusted("confirmed_profile_json", JSON.stringify(input.profile))}\n\n${untrusted("cv_text", redactPii(input.text), 16_000)}`,
    schema: cvAnalysisSchema,
    userId: input.userId,
    maxOutputTokens: 3500,
    temperature: 0.2,
    mockInput: { role: input.role, profile: input.profile },
  });
}

/* ── CV improvement ── */
export async function suggestCvImprovements(input: { profile: CvProfile; role: RoleContext; userId: string }) {
  const { suggestions } = await runStructured({
    task: "cv.improve",
    promptVersion: cvImprovePrompt.version,
    instructions: cvImprovePrompt.instructions,
    prompt: `${roleBlock(input.role)}\n\n${untrusted("confirmed_profile_json", JSON.stringify(input.profile))}`,
    schema: cvSuggestionsSchema,
    userId: input.userId,
    maxOutputTokens: 5000,
    temperature: 0.4,
    mockInput: { profile: input.profile, role: input.role },
  });
  // Discard suggestions that point at bullets which do not exist or misquote the original.
  return suggestions.filter((s) => {
    if (s.kind !== "bullet") return true;
    const original = input.profile.experience[s.experienceIndex]?.bullets[s.bulletIndex];
    return typeof original === "string" && s.suggested.trim().length > 0;
  }).map((s) => (s.kind === "bullet" ? { ...s, original: input.profile.experience[s.experienceIndex].bullets[s.bulletIndex] } : s.kind === "summary" ? { ...s, original: input.profile.summary } : s));
}
