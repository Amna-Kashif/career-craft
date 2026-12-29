import type { BadgeTone } from "@/components/ui/card";

/** Presentation constants shared by the assessment, readiness, skill-gap and analytics pages. No server imports. */

export const STAGE_LABEL: Record<string, string> = {
  profile_review: "CV and profile review",
  foundation: "Foundation assessment",
  role_skills: "Role-specific skills",
  applied: "Applied problem-solving",
  interview: "Interview readiness",
  final: "Final readiness assessment",
  practice: "Practice",
};

export type MatrixCategoryKey = "strength" | "developing" | "priority" | "not_assessed";

export const CATEGORY_LABEL: Record<MatrixCategoryKey, string> = {
  strength: "Demonstrated strength",
  developing: "Developing skill",
  priority: "Priority improvement",
  not_assessed: "Not yet assessed",
};

export const CATEGORY_TONE: Record<MatrixCategoryKey, BadgeTone> = {
  strength: "success",
  developing: "warning",
  priority: "danger",
  not_assessed: "neutral",
};

export const ATTEMPT_STATUS_LABEL: Record<string, string> = {
  generating: "Preparing questions",
  ready: "Ready to start",
  in_progress: "In progress",
  grading: "Being graded",
  graded: "Graded",
  generation_failed: "Preparation failed",
};

export const DISCLAIMER =
  "Readiness scores are educational estimates based on your CV and your assessment performance on this platform. They are not guarantees of employment and are not official employer eligibility decisions.";

/** One decimal at most, no trailing ".0". */
export function num(n: number) {
  return (Math.round(n * 10) / 10).toString();
}

export function minutesLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
