import { fingerprint, similarity } from "@/lib/ai/duplicate-detection";
import { normalizeText } from "@/lib/ai/sanitize";
import { bankQuestionInputSchema, type BankQuestionInput } from "./schema";
import { TAXONOMY } from "./taxonomy";

/**
 * Quality gate for bank questions. Pure, used by the seed script, the admin importer and tests.
 * Errors block a question from entering the bank; warnings are reported for review.
 */

export type Issue = { key: string; level: "error" | "warning"; message: string };

const NEGATED = /\b(all|none) of the above\b|\bboth [a-d] and [a-d]\b|\ball of these\b|\bnone of these\b/i;

export type BankRules = {
  categorySlug: string;
  roleSlugs: string[];
  /** Live taxonomy (from the database). Falls back to the built-in one for seed files. */
  categories?: { slug: string; subcategorySlugs: string[] }[];
  /** Existing questions to compare against (for duplicates across files or against the live bank). */
  existing?: { key: string; text: string; fingerprint: string }[];
};

export function validateQuestion(raw: unknown, rules: BankRules): { question?: BankQuestionInput; issues: Issue[] } {
  const parsed = bankQuestionInputSchema.safeParse(raw);
  const keyGuess = typeof (raw as { key?: unknown })?.key === "string" ? (raw as { key: string }).key : "(no key)";
  if (!parsed.success) {
    return { issues: parsed.error.issues.map((i) => ({ key: keyGuess, level: "error" as const, message: `${i.path.join(".") || "question"}: ${i.message}` })) };
  }
  const q = parsed.data;
  const issues: Issue[] = [];
  const err = (message: string) => issues.push({ key: q.key, level: "error", message });
  const warn = (message: string) => issues.push({ key: q.key, level: "warning", message });

  const known = rules.categories ?? TAXONOMY.map((c) => ({ slug: c.slug, subcategorySlugs: c.subcategories.map((s) => s.slug) }));
  const cat = known.find((c) => c.slug === rules.categorySlug);
  if (!cat) err(`unknown category ${rules.categorySlug}`);
  else if (!cat.subcategorySlugs.includes(q.subcategory)) err(`subcategory "${q.subcategory}" does not belong to ${rules.categorySlug}`);
  for (const r of q.roles) if (!rules.roleSlugs.includes(r)) err(`unknown role slug "${r}"`);

  const text = q.question.trim();
  if (text.length < 25) err("question text is too short to be unambiguous");
  if (text.length > 450) err("question text is too long (max 450 characters); move material into context");
  if (q.context.length > 900) err("context is too long (max 900 characters)");
  if (!/[?:.]$|\b(is|are|was|were)\s*_+/.test(text) && !/_{3,}/.test(text)) warn("question does not end with punctuation");

  const opts = q.options.map((o) => o.trim());
  if (opts.some((o) => o.length < 1 || o.length > 220)) err("each option must be 1-220 characters");
  const norm = opts.map((o) => normalizeText(o));
  if (new Set(norm).size !== 4) err("options must be distinct");
  if (opts.some((o) => NEGATED.test(o))) err('options must not use "all/none of the above" or "both A and B" patterns');
  if (norm.some((o) => o === normalizeText(text))) err("an option repeats the question");
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (opts[i].length > 12 && similarity(opts[i], opts[j]) > 0.92) warn(`options ${i + 1} and ${j + 1} are nearly identical`);

  const expl = q.explanation.trim();
  if (expl.length < 40) err("explanation must explain why the answer is correct (at least 40 characters)");
  if (expl.length > 700) warn("explanation is long (over 700 characters)");

  if (q.kind === "calculation" && !/\d/.test(`${text} ${q.context}`)) err("a calculation question must contain figures");
  if (q.kind === "case" && q.context.trim().length < 40) err("a case question needs a context of at least 40 characters");
  if (q.kind === "case" && /\bcase\b/i.test(text) === false && q.context.trim().length === 0) warn("case question without context");
  if (q.skills.some((s) => !/^[a-z0-9][a-z0-9-]*$/.test(s))) err("skills must be lower-case kebab-case tags (e.g. vlookup, journal-entries)");

  const longest = Math.max(...opts.map((o) => o.length));
  if (opts[q.correct].length === longest && longest - Math.max(...opts.filter((_, i) => i !== q.correct).map((o) => o.length)) > 30) warn("correct answer is much longer than the distractors (answer-length cue)");

  if (/\b(always|never)\b/i.test(opts[q.correct]) && !/\b(always|never)\b/i.test(opts.filter((_, i) => i !== q.correct).join(" "))) warn("only the correct option uses an absolute word");

  const fp = fingerprint(text);
  const dupe = rules.existing?.find((e) => e.key !== q.key && e.fingerprint === fp);
  if (dupe) err(`exact duplicate of ${dupe.key}`);
  else if (rules.existing) {
    for (const e of rules.existing) {
      if (e.key === q.key) continue;
      const s = similarity(text, e.text);
      if (s >= 0.8) {
        warn(`very similar to ${e.key} (${s.toFixed(2)})`);
        break;
      }
    }
  }
  return { question: q, issues };
}

export type FileReport = {
  category: string;
  total: number;
  valid: BankQuestionInput[];
  errors: Issue[];
  warnings: Issue[];
  byDifficulty: Record<1 | 2 | 3, number>;
  byKind: Record<string, number>;
  bySubcategory: Record<string, number>;
  correctIndex: number[];
  problems: string[];
};

export const CATEGORY_QUOTAS: Record<string, { total: number; kinds: Record<string, number>; difficulty: [number, number, number] }> = {
  "excel-office": { total: 100, kinds: { concept: 25, calculation: 20, scenario: 12, case: 5, interview: 3 }, difficulty: [30, 35, 20] },
  accounting: { total: 100, kinds: { concept: 25, calculation: 25, scenario: 12, case: 6, interview: 3 }, difficulty: [30, 35, 20] },
  finance: { total: 100, kinds: { concept: 20, calculation: 30, scenario: 12, case: 6, interview: 3 }, difficulty: [30, 35, 20] },
  hr: { total: 100, kinds: { concept: 30, calculation: 3, scenario: 18, case: 6, interview: 12 }, difficulty: [30, 35, 20] },
  marketing: { total: 100, kinds: { concept: 30, calculation: 3, scenario: 15, case: 6, interview: 8 }, difficulty: [30, 35, 20] },
  "business-communication": { total: 100, kinds: { concept: 20, calculation: 0, scenario: 25, case: 6, interview: 15 }, difficulty: [30, 35, 20] },
};

/** Validates a whole category file: each question plus distribution, coverage and duplicate rules. */
export function validateFile(file: { category: string; questions: unknown[] }, roleSlugs: string[], externalExisting: BankRules["existing"] = []): FileReport {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const valid: BankQuestionInput[] = [];
  const seen: NonNullable<BankRules["existing"]> = [...externalExisting];
  const keys = new Set<string>();
  const prefix = new Map<string, number>();

  for (const raw of file.questions) {
    const { question, issues } = validateQuestion(raw, { categorySlug: file.category, roleSlugs, existing: seen });
    for (const i of issues) (i.level === "error" ? errors : warnings).push(i);
    if (!question) continue;
    if (keys.has(question.key)) {
      errors.push({ key: question.key, level: "error", message: "duplicate key" });
      continue;
    }
    keys.add(question.key);
    prefix.set(question.key.split("-")[0], (prefix.get(question.key.split("-")[0]) ?? 0) + 1);
    if (!issues.some((i) => i.level === "error")) {
      valid.push(question);
      seen.push({ key: question.key, text: question.question, fingerprint: fingerprint(question.question) });
    }
  }

  const byDifficulty: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
  const byKind: Record<string, number> = {};
  const bySubcategory: Record<string, number> = {};
  const correctIndex = [0, 0, 0, 0];
  for (const q of valid) {
    byDifficulty[q.difficulty]++;
    byKind[q.kind] = (byKind[q.kind] ?? 0) + 1;
    bySubcategory[q.subcategory] = (bySubcategory[q.subcategory] ?? 0) + 1;
    correctIndex[q.correct]++;
  }

  const problems: string[] = [];
  const quota = CATEGORY_QUOTAS[file.category];
  const cat = TAXONOMY.find((c) => c.slug === file.category);
  if (!cat) problems.push(`unknown category ${file.category}`);
  if (prefix.size > 1) problems.push(`keys use more than one prefix: ${[...prefix.keys()].join(", ")}`);
  if (quota) {
    if (valid.length < quota.total) problems.push(`only ${valid.length} valid questions; target is ${quota.total}`);
    (["beginner", "intermediate", "advanced"] as const).forEach((name, i) => {
      const have = byDifficulty[(i + 1) as 1 | 2 | 3];
      if (have < quota.difficulty[i]) problems.push(`${name}: ${have} (need at least ${quota.difficulty[i]})`);
    });
    for (const [kind, min] of Object.entries(quota.kinds)) if ((byKind[kind] ?? 0) < min) problems.push(`kind ${kind}: ${byKind[kind] ?? 0} (need at least ${min})`);
  }
  if (cat) {
    for (const s of cat.subcategories) {
      const n = bySubcategory[s.slug] ?? 0;
      if (n < 6) problems.push(`subcategory ${s.slug}: ${n} questions (need at least 6)`);
      if (n > 16) problems.push(`subcategory ${s.slug}: ${n} questions (at most 16, to keep coverage even)`);
    }
  }
  const n = valid.length || 1;
  correctIndex.forEach((c, i) => {
    const share = c / n;
    if (share < 0.18 || share > 0.32) problems.push(`correct answer is option ${"ABCD"[i]} in ${(share * 100).toFixed(0)}% of questions (keep each between 18% and 32%)`);
  });

  return { category: file.category, total: file.questions.length, valid, errors, warnings, byDifficulty, byKind, bySubcategory, correctIndex, problems };
}
