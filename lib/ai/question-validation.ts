import { isObjective, type GeneratedQuestion, type QuestionReview, type QuestionType } from "./schemas";
import { normalizeText } from "./sanitize";

/** Structural validation of an AI-generated question against its blueprint slot. Pure. Returns a list of problems (empty = valid). */

export type SlotSpec = { slot: number; type: QuestionType; competency: string; difficulty: number; marks: number };

const BANNED_OPTION = /\b(all|none) of the above\b|\bboth [a-d] and [a-d]\b/i;

export function validateQuestion(q: GeneratedQuestion, slot: SlotSpec | undefined): string[] {
  const issues: string[] = [];
  if (!slot) return ["Question does not correspond to a blueprint slot."];
  if (q.type !== slot.type) issues.push(`Type ${q.type} does not match requested ${slot.type}.`);
  if (q.text.trim().length < 20) issues.push("Question text is too short to be unambiguous.");
  if (/\b(as an ai|language model)\b/i.test(q.text)) issues.push("Question contains model self-reference.");
  if (!q.explanation.trim()) issues.push("Missing explanation.");

  if (q.type === "mcq_single" || q.type === "mcq_multi") {
    const opts = q.options.map((o) => o.trim());
    if (opts.length < 3 || opts.length > 6) issues.push("MCQ must have between 3 and 6 options.");
    if (opts.some((o) => !o)) issues.push("MCQ has an empty option.");
    if (new Set(opts.map((o) => normalizeText(o))).size !== opts.length) issues.push("MCQ has duplicate options.");
    if (opts.some((o) => BANNED_OPTION.test(o))) issues.push("MCQ uses an 'all/none of the above' style option.");
    const idx = [...new Set(q.correctOptionIndexes)];
    if (idx.length !== q.correctOptionIndexes.length) issues.push("Correct option indexes are repeated.");
    if (idx.some((i) => i < 0 || i >= opts.length)) issues.push("A correct option index does not match any option.");
    if (q.type === "mcq_single" && idx.length !== 1) issues.push("Single-answer MCQ must have exactly one correct option.");
    if (q.type === "mcq_multi" && (idx.length < 2 || idx.length >= opts.length)) issues.push("Multi-answer MCQ needs at least two correct options and at least one incorrect option.");
  } else if (q.options.length > 0 && isObjective(q.type)) {
    issues.push("Non-MCQ question must not include options.");
  }

  if (q.type === "numerical") {
    if (!Number.isFinite(q.numericAnswer)) issues.push("Numerical answer is not a finite number.");
    if (q.numericTolerance < 0) issues.push("Numerical tolerance is negative.");
    if (Math.abs(q.numericAnswer) > 0 && q.numericTolerance > Math.abs(q.numericAnswer) * 0.05 + 1e-9) issues.push("Numerical tolerance is too wide to discriminate.");
    if (!/\d/.test(`${q.text} ${q.context}`)) issues.push("Numerical question provides no figures to work from.");
  }

  if (!isObjective(q.type)) {
    if (q.rubric.length < 2) issues.push("Written question needs at least two rubric criteria.");
    const total = q.rubric.reduce((s, r) => s + r.points, 0);
    if (Math.abs(total - slot.marks) > 0.01) issues.push(`Rubric points (${total}) do not sum to the question's marks (${slot.marks}).`);
    if (!q.modelAnswer.trim()) issues.push("Written question is missing a model answer.");
  }
  if ((q.type === "case_study" || q.type === "code_reading") && q.context.trim().length < 40) issues.push(`${q.type} requires supporting context.`);
  return issues;
}

const sameSet = (a: number[], b: number[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * Cross-checks the generator's answer key against an independent reviewer who solved the
 * question without seeing the key. Disagreement means the question is ambiguous or the key is wrong.
 */
export function reconcileWithReview(q: GeneratedQuestion, review: QuestionReview | undefined): string | null {
  if (!review) return null; // reviewer returned nothing for this slot: structural checks still apply
  if (!review.clear) return `Reviewer found the question unclear: ${review.issue || "no reason given"}`;
  if (!isObjective(q.type)) return null;
  if (!review.confident) return "Reviewer could not determine a single defensible answer.";
  if (q.type === "mcq_single" || q.type === "mcq_multi") {
    return sameSet(q.correctOptionIndexes, review.solvedOptionIndexes) ? null : "Independent review disagreed with the answer key.";
  }
  if (q.type === "true_false") return q.correctBoolean === review.solvedBoolean ? null : "Independent review disagreed with the true/false key.";
  if (q.type === "numerical") {
    const tol = Math.max(q.numericTolerance, Math.abs(q.numericAnswer) * 0.005, 1e-6);
    return Math.abs(q.numericAnswer - review.solvedNumeric) <= tol ? null : `Independent calculation (${review.solvedNumeric}) does not match the answer key (${q.numericAnswer}).`;
  }
  return null;
}
