import { cvProfileSchema, type CvProfile, type CvSuggestion } from "@/lib/ai/schemas";

export type AcceptedSuggestion = { suggestion: CvSuggestion; userText?: string; confirmedTrue?: boolean };

/**
 * Applies only what the user explicitly accepted. Pure.
 * - Keywords are added only when the user confirmed they genuinely have the skill.
 * - Achievement prompts add only the user's own text.
 * - Bullet rewrites can only replace a bullet that already exists.
 */
export function applySuggestions(profile: CvProfile, accepted: AcceptedSuggestion[]): CvProfile {
  const next: CvProfile = structuredClone(profile);
  for (const { suggestion: s, userText, confirmedTrue } of accepted) {
    const text = (userText ?? s.suggested).trim();
    if (s.kind === "summary" && text) next.summary = text.slice(0, 1500);
    else if (s.kind === "bullet" && text) {
      const exp = next.experience[s.experienceIndex];
      if (exp && typeof exp.bullets[s.bulletIndex] === "string") exp.bullets[s.bulletIndex] = text.slice(0, 500);
    } else if (s.kind === "keyword" && confirmedTrue && text) {
      if (!next.technicalSkills.some((k) => k.toLowerCase() === text.toLowerCase())) next.technicalSkills.push(text.slice(0, 80));
    } else if (s.kind === "achievement_prompt" && userText?.trim()) {
      next.achievements.push(userText.trim().slice(0, 400));
    }
  }
  return cvProfileSchema.parse(next);
}
