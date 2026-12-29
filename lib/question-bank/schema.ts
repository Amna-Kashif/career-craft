import { z } from "zod";
import { BANK_KINDS } from "./taxonomy";

/** On-disk / import format for one bank question. Used by seed files, CSV import and JSON import. */
export const bankQuestionInputSchema = z.object({
  key: z.string().regex(/^[a-z]{2,4}-\d{3,4}$/, "key must look like exc-001"),
  subcategory: z.string().min(1),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  kind: z.enum(BANK_KINDS as [string, ...string[]]),
  question: z.string().min(1),
  context: z.string().default(""),
  options: z.array(z.string().min(1)).length(4),
  /** Index (0-3) of the correct option. */
  correct: z.number().int().min(0).max(3),
  explanation: z.string().min(1),
  skills: z.array(z.string().min(1)).min(1).max(6),
  roles: z.array(z.string().min(1)).min(1),
  marks: z.number().positive().max(10).optional(),
  seconds: z.number().int().min(15).max(600).optional(),
});
export type BankQuestionInput = z.infer<typeof bankQuestionInputSchema>;

export const bankFileSchema = z.object({
  category: z.string().min(1),
  questions: z.array(z.unknown()),
});

/** Default marks and time by difficulty. Advanced questions carry more weight. */
export const DEFAULT_MARKS: Record<1 | 2 | 3, number> = { 1: 1, 2: 1, 3: 2 };
export const DEFAULT_SECONDS: Record<1 | 2 | 3, number> = { 1: 45, 2: 75, 3: 110 };
