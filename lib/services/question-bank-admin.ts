import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  bankQuestionOptions,
  bankQuestionRoles,
  bankQuestionSkills,
  bankQuestions,
  generatedQuestions,
  jobRoles,
  questionCategories,
  questionSubcategories,
  type BankKind,
} from "@/lib/db/schema";
import { fingerprint, prepareText, similarityPrepared } from "@/lib/ai/duplicate-detection";
import { UserFacingError } from "@/lib/cv/extract";
import { BANK_KINDS } from "@/lib/question-bank/taxonomy";
import { DEFAULT_MARKS, DEFAULT_SECONDS, type BankQuestionInput } from "@/lib/question-bank/schema";
import { validateQuestion, type Issue } from "@/lib/question-bank/validate";
import { slugify } from "@/lib/utils";
import { audit } from "./platform";
import { loadTaxonomy } from "./question-bank";

/* ── Statistics ── */

export async function getBankStats() {
  const taxonomy = await loadTaxonomy({ includeInactive: true });
  const rows = await db
    .select({ categoryId: bankQuestions.categoryId, difficulty: bankQuestions.difficulty, kind: bankQuestions.kind, active: bankQuestions.isActive, served: bankQuestions.timesServed, correct: bankQuestions.timesCorrect })
    .from(bankQuestions);
  const perCategory = taxonomy.categories.map((c) => {
    const mine = rows.filter((r) => r.categoryId === c.id);
    const active = mine.filter((r) => r.active);
    const served = mine.reduce((s, r) => s + r.served, 0);
    const correct = mine.reduce((s, r) => s + r.correct, 0);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      isActive: c.isActive,
      total: mine.length,
      active: active.length,
      beginner: active.filter((r) => r.difficulty === 1).length,
      intermediate: active.filter((r) => r.difficulty === 2).length,
      advanced: active.filter((r) => r.difficulty >= 3).length,
      kinds: Object.fromEntries(BANK_KINDS.map((k) => [k, active.filter((r) => r.kind === k).length])) as Record<BankKind, number>,
      served,
      accuracy: served > 0 ? Math.round((correct / served) * 1000) / 10 : null,
      neverServed: active.filter((r) => r.served === 0).length,
    };
  });
  const roleRows = await db
    .select({ roleId: jobRoles.id, title: jobRoles.title, n: sql<number>`count(${bankQuestions.id})::int` })
    .from(jobRoles)
    .leftJoin(bankQuestionRoles, eq(bankQuestionRoles.jobRoleId, jobRoles.id))
    .leftJoin(bankQuestions, and(eq(bankQuestions.id, bankQuestionRoles.questionId), eq(bankQuestions.isActive, true)))
    .where(eq(jobRoles.isActive, true))
    .groupBy(jobRoles.id, jobRoles.title)
    .orderBy(asc(sql`count(${bankQuestions.id})`), asc(jobRoles.title));
  const active = rows.filter((r) => r.active);
  return {
    total: rows.length,
    active: active.length,
    inactive: rows.length - active.length,
    served: active.reduce((s, r) => s + r.served, 0),
    perCategory,
    roleCoverage: roleRows.map((r) => ({ roleId: r.roleId, title: r.title, questions: r.n })),
  };
}

/* ── Browsing ── */

export type BankFilter = { q?: string; categorySlug?: string; subcategorySlug?: string; difficulty?: number; kind?: string; status?: "active" | "inactive" | "all"; source?: string; page?: number; pageSize?: number };

export async function listBankQuestions(f: BankFilter) {
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, f.pageSize ?? 25));
  const where = [] as ReturnType<typeof eq>[];
  if (f.q?.trim()) {
    const term = `%${f.q.trim().replace(/[%_]/g, "\\$&")}%`;
    where.push(or(ilike(bankQuestions.text, term), ilike(bankQuestions.externalKey, term), ilike(bankQuestions.explanation, term))!);
  }
  if (f.categorySlug) where.push(eq(questionCategories.slug, f.categorySlug));
  if (f.subcategorySlug) where.push(eq(questionSubcategories.slug, f.subcategorySlug));
  if (f.difficulty) where.push(eq(bankQuestions.difficulty, f.difficulty));
  if (f.kind && (BANK_KINDS as string[]).includes(f.kind)) where.push(eq(bankQuestions.kind, f.kind as BankKind));
  if (f.status === "active") where.push(eq(bankQuestions.isActive, true));
  if (f.status === "inactive") where.push(eq(bankQuestions.isActive, false));
  if (f.source && ["seed", "admin", "import"].includes(f.source)) where.push(eq(bankQuestions.source, f.source as "seed"));
  const cond = where.length ? and(...where) : undefined;
  const base = db.select({ n: sql<number>`count(*)::int` }).from(bankQuestions).innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId)).innerJoin(questionSubcategories, eq(questionSubcategories.id, bankQuestions.subcategoryId));
  const [{ n }] = await (cond ? base.where(cond) : base);
  const sel = db
    .select({
      id: bankQuestions.id,
      externalKey: bankQuestions.externalKey,
      text: bankQuestions.text,
      kind: bankQuestions.kind,
      difficulty: bankQuestions.difficulty,
      isActive: bankQuestions.isActive,
      source: bankQuestions.source,
      editedByAdmin: bankQuestions.editedByAdmin,
      timesServed: bankQuestions.timesServed,
      timesCorrect: bankQuestions.timesCorrect,
      updatedAt: bankQuestions.updatedAt,
      categoryName: questionCategories.name,
      categorySlug: questionCategories.slug,
      subcategoryName: questionSubcategories.name,
      subcategorySlug: questionSubcategories.slug,
    })
    .from(bankQuestions)
    .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
    .innerJoin(questionSubcategories, eq(questionSubcategories.id, bankQuestions.subcategoryId));
  const rows = await (cond ? sel.where(cond) : sel).orderBy(asc(questionCategories.position), asc(questionSubcategories.position), asc(bankQuestions.difficulty), asc(bankQuestions.externalKey)).limit(pageSize).offset((page - 1) * pageSize);
  return { rows, total: n, page, pageSize, pages: Math.max(1, Math.ceil(n / pageSize)) };
}

export async function getBankQuestion(id: string) {
  const [q] = await db
    .select({ q: bankQuestions, categorySlug: questionCategories.slug, categoryName: questionCategories.name, subcategorySlug: questionSubcategories.slug, subcategoryName: questionSubcategories.name })
    .from(bankQuestions)
    .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
    .innerJoin(questionSubcategories, eq(questionSubcategories.id, bankQuestions.subcategoryId))
    .where(eq(bankQuestions.id, id));
  if (!q) return null;
  const options = await db.select().from(bankQuestionOptions).where(eq(bankQuestionOptions.questionId, id)).orderBy(asc(bankQuestionOptions.position));
  const skills = await db.select().from(bankQuestionSkills).where(eq(bankQuestionSkills.questionId, id));
  const roles = await db.select({ slug: jobRoles.slug, title: jobRoles.title }).from(bankQuestionRoles).innerJoin(jobRoles, eq(jobRoles.id, bankQuestionRoles.jobRoleId)).where(eq(bankQuestionRoles.questionId, id));
  const [{ flagged }] = await db.select({ flagged: sql<number>`count(*)::int` }).from(generatedQuestions).where(and(eq(generatedQuestions.bankQuestionId, id), eq(generatedQuestions.userFlagged, true)));
  return { ...q.q, categorySlug: q.categorySlug, categoryName: q.categoryName, subcategorySlug: q.subcategorySlug, subcategoryName: q.subcategoryName, options: options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })), skills: skills.map((s) => s.skill), roles, userReports: flagged };
}

/* ── Create and edit ── */

const levelSchema = z.coerce.number().int().min(1).max(3);
export const questionFormSchema = z.object({
  id: z.string().optional(),
  categorySlug: z.string().min(1),
  subcategorySlug: z.string().min(1),
  text: z.string().min(1),
  context: z.string().default(""),
  kind: z.enum(BANK_KINDS as [string, ...string[]]),
  difficulty: levelSchema,
  options: z.array(z.string()).length(4),
  correct: z.coerce.number().int().min(0).max(3),
  explanation: z.string().min(1),
  skills: z.array(z.string()).default([]),
  roleSlugs: z.array(z.string()).default([]),
  marks: z.coerce.number().positive().max(10).optional(),
  seconds: z.coerce.number().int().min(15).max(600).optional(),
  isActive: z.boolean().default(true),
});
export type QuestionForm = z.infer<typeof questionFormSchema>;

const tagify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

async function validationContext(excludeId?: string) {
  const taxonomy = await loadTaxonomy({ includeInactive: true });
  const roles = await db.select({ id: jobRoles.id, slug: jobRoles.slug }).from(jobRoles);
  const existing = await db.select({ id: bankQuestions.id, text: bankQuestions.text, fingerprint: bankQuestions.fingerprint, key: bankQuestions.externalKey }).from(bankQuestions).where(excludeId ? ne(bankQuestions.id, excludeId) : undefined);
  return {
    categories: taxonomy.categories.map((c) => ({ slug: c.slug, subcategorySlugs: c.subcategories.map((s) => s.slug) })),
    roles,
    existing: existing.map((e) => ({ key: e.key ?? e.id, text: e.text, fingerprint: e.fingerprint })),
  };
}

const toIssueText = (issues: Issue[]) => issues.filter((i) => i.level === "error").map((i) => i.message).join("; ");

export async function saveBankQuestion(adminId: string, raw: unknown) {
  const parsed = questionFormSchema.safeParse(raw);
  if (!parsed.success) throw new UserFacingError(parsed.error.issues[0]?.message ?? "Please check the question form.");
  const f = parsed.data;
  const ctx = await validationContext(f.id);
  const skills = [...new Set(f.skills.map(tagify).filter(Boolean))];
  const { question, issues } = validateQuestion(
    { key: "adm-0001", subcategory: f.subcategorySlug, difficulty: f.difficulty, kind: f.kind, question: f.text, context: f.context, options: f.options, correct: f.correct, explanation: f.explanation, skills: skills.length ? skills : ["general"], roles: f.roleSlugs.length ? f.roleSlugs : [ctx.roles[0]?.slug ?? "none"], marks: f.marks, seconds: f.seconds },
    { categorySlug: f.categorySlug, roleSlugs: ctx.roles.map((r) => r.slug), categories: ctx.categories, existing: ctx.existing },
  );
  if (!question || issues.some((i) => i.level === "error")) throw new UserFacingError(toIssueText(issues) || "This question did not pass validation.");

  const [cat] = await db.select().from(questionCategories).where(eq(questionCategories.slug, f.categorySlug));
  const [sub] = await db.select().from(questionSubcategories).where(eq(questionSubcategories.slug, f.subcategorySlug));
  const roleIds = ctx.roles.filter((r) => f.roleSlugs.includes(r.slug)).map((r) => r.id);
  const values = {
    categoryId: cat.id,
    subcategoryId: sub.id,
    text: f.text.trim(),
    context: f.context.trim(),
    kind: f.kind as BankKind,
    difficulty: f.difficulty,
    marks: f.marks ?? DEFAULT_MARKS[f.difficulty as 1 | 2 | 3],
    estimatedSeconds: f.seconds ?? DEFAULT_SECONDS[f.difficulty as 1 | 2 | 3],
    explanation: f.explanation.trim(),
    fingerprint: fingerprint(f.text),
    isActive: f.isActive,
  };
  const id = await db.transaction(async (tx) => {
    let qid = f.id;
    if (qid) {
      const [cur] = await tx.select({ source: bankQuestions.source }).from(bankQuestions).where(eq(bankQuestions.id, qid));
      if (!cur) throw new UserFacingError("That question could not be found.");
      await tx.update(bankQuestions).set({ ...values, editedByAdmin: true }).where(eq(bankQuestions.id, qid));
      await tx.delete(bankQuestionOptions).where(eq(bankQuestionOptions.questionId, qid));
      await tx.delete(bankQuestionSkills).where(eq(bankQuestionSkills.questionId, qid));
      await tx.delete(bankQuestionRoles).where(eq(bankQuestionRoles.questionId, qid));
    } else {
      const [row] = await tx.insert(bankQuestions).values({ ...values, source: "admin" }).returning({ id: bankQuestions.id });
      qid = row.id;
    }
    await tx.insert(bankQuestionOptions).values(f.options.map((t, i) => ({ questionId: qid!, position: i, text: t.trim(), isCorrect: i === f.correct })));
    if (skills.length) await tx.insert(bankQuestionSkills).values(skills.map((skill) => ({ questionId: qid!, skill })));
    if (roleIds.length) await tx.insert(bankQuestionRoles).values(roleIds.map((jobRoleId) => ({ questionId: qid!, jobRoleId })));
    return qid!;
  });
  await audit(adminId, f.id ? "bank.question.update" : "bank.question.create", "bank_question", id);
  return { id, warnings: issues.filter((i) => i.level === "warning").map((i) => i.message) };
}

export async function setBankQuestionActive(adminId: string, id: string, active: boolean) {
  const updated = await db.update(bankQuestions).set({ isActive: active, editedByAdmin: true }).where(eq(bankQuestions.id, id)).returning({ id: bankQuestions.id });
  if (!updated.length) throw new UserFacingError("That question could not be found.");
  await audit(adminId, active ? "bank.question.activate" : "bank.question.deactivate", "bank_question", id);
}

/** Questions that have been served keep their history: those can only be deactivated. */
export async function deleteBankQuestion(adminId: string, id: string) {
  const [q] = await db.select({ served: bankQuestions.timesServed }).from(bankQuestions).where(eq(bankQuestions.id, id));
  if (!q) throw new UserFacingError("That question could not be found.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(generatedQuestions).where(eq(generatedQuestions.bankQuestionId, id));
  if (q.served > 0 || n > 0) throw new UserFacingError("This question has already been shown to users, so it is kept for their history. Deactivate it instead.");
  await db.delete(bankQuestions).where(eq(bankQuestions.id, id));
  await audit(adminId, "bank.question.delete", "bank_question", id);
}

/* ── Categories and subcategories ── */

const kw = (s: string | string[]) => (Array.isArray(s) ? s : s.split(/[,\n]/)).map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 40);

export async function createCategory(adminId: string, input: { name: string; description?: string; keywords?: string | string[] }) {
  const name = input.name.trim();
  if (name.length < 2) throw new UserFacingError("Enter a category name.");
  const slug = slugify(name);
  const [dupe] = await db.select({ id: questionCategories.id }).from(questionCategories).where(eq(questionCategories.slug, slug));
  if (dupe) throw new UserFacingError("A category with that name already exists.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(questionCategories);
  const [row] = await db.insert(questionCategories).values({ slug, name, description: input.description?.trim() ?? "", keywords: kw(input.keywords ?? name), position: n }).returning({ id: questionCategories.id });
  await audit(adminId, "bank.category.create", "question_category", row.id);
  return row.id;
}

export async function updateCategory(adminId: string, id: string, input: { name?: string; description?: string; keywords?: string | string[]; isActive?: boolean }) {
  const set: Partial<typeof questionCategories.$inferInsert> = {};
  if (input.name !== undefined) {
    if (input.name.trim().length < 2) throw new UserFacingError("Enter a category name.");
    set.name = input.name.trim();
  }
  if (input.description !== undefined) set.description = input.description.trim();
  if (input.keywords !== undefined) set.keywords = kw(input.keywords);
  if (input.isActive !== undefined) set.isActive = input.isActive;
  const u = await db.update(questionCategories).set(set).where(eq(questionCategories.id, id)).returning({ id: questionCategories.id });
  if (!u.length) throw new UserFacingError("That category could not be found.");
  await audit(adminId, "bank.category.update", "question_category", id, set);
}

export async function createSubcategory(adminId: string, input: { categorySlug: string; name: string; keywords?: string | string[] }) {
  const name = input.name.trim();
  if (name.length < 2) throw new UserFacingError("Enter a topic name.");
  const [cat] = await db.select().from(questionCategories).where(eq(questionCategories.slug, input.categorySlug));
  if (!cat) throw new UserFacingError("That category could not be found.");
  let slug = slugify(`${cat.slug.split("-")[0]}-${name}`);
  const [dupe] = await db.select({ id: questionSubcategories.id }).from(questionSubcategories).where(eq(questionSubcategories.slug, slug));
  if (dupe) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(questionSubcategories).where(eq(questionSubcategories.categoryId, cat.id));
  const [row] = await db.insert(questionSubcategories).values({ categoryId: cat.id, slug, name, keywords: kw(input.keywords ?? name), position: n }).returning({ id: questionSubcategories.id });
  await audit(adminId, "bank.subcategory.create", "question_subcategory", row.id);
  return row.id;
}

export async function updateSubcategory(adminId: string, id: string, input: { name?: string; keywords?: string | string[]; isActive?: boolean }) {
  const set: Partial<typeof questionSubcategories.$inferInsert> = {};
  if (input.name !== undefined) {
    if (input.name.trim().length < 2) throw new UserFacingError("Enter a topic name.");
    set.name = input.name.trim();
  }
  if (input.keywords !== undefined) set.keywords = kw(input.keywords);
  if (input.isActive !== undefined) set.isActive = input.isActive;
  const u = await db.update(questionSubcategories).set(set).where(eq(questionSubcategories.id, id)).returning({ id: questionSubcategories.id });
  if (!u.length) throw new UserFacingError("That topic could not be found.");
  await audit(adminId, "bank.subcategory.update", "question_subcategory", id, set);
}

/* ── Bulk import (JSON and CSV) ── */

export type ImportRowReport = { index: number; ok: boolean; category: string; subcategory: string; question: string; errors: string[]; warnings: string[] };

/** Minimal RFC-4180 CSV parser: quoted fields, escaped quotes and newlines inside quotes. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') (cur += '"', i++);
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(cur), (cur = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

const LEVELS: Record<string, 1 | 2 | 3> = { beginner: 1, easy: 1, intermediate: 2, medium: 2, advanced: 3, hard: 3, "1": 1, "2": 2, "3": 3 };
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/[;|]/) : []).map((s) => s.trim()).filter(Boolean);

/** Accepts the seed-file shape or a flat CSV-style row and returns the validator's input. */
function normaliseRow(r: Record<string, unknown>, n: number): { category: string; input: Record<string, unknown> } {
  const get = (...names: string[]) => names.map((k) => r[k]).find((v) => v !== undefined && v !== "");
  const options = Array.isArray(r.options) ? r.options.map(String) : ["option_a", "option_b", "option_c", "option_d"].map((k) => String(r[k] ?? ""));
  const correctRaw = get("correct", "answer");
  const correct = typeof correctRaw === "number" ? correctRaw : /^[A-Da-d]$/.test(String(correctRaw ?? "")) ? "abcd".indexOf(String(correctRaw).toLowerCase()) : Number(correctRaw);
  const diffRaw = String(get("difficulty", "level") ?? "").toLowerCase();
  return {
    category: String(get("category", "category_slug") ?? "").trim(),
    input: {
      key: `imp-${String(n + 1).padStart(4, "0")}`,
      subcategory: String(get("subcategory", "subcategory_slug", "topic") ?? "").trim(),
      difficulty: LEVELS[diffRaw] ?? Number.NaN,
      kind: String(get("kind", "type") ?? "concept").trim().toLowerCase(),
      question: String(get("question", "text") ?? ""),
      context: String(get("context") ?? ""),
      options,
      correct,
      explanation: String(get("explanation") ?? ""),
      skills: list(get("skills")),
      roles: list(get("roles")),
      marks: get("marks") === undefined ? undefined : Number(get("marks")),
      seconds: get("seconds") === undefined ? undefined : Number(get("seconds")),
    },
  };
}

export const IMPORT_LIMITS = { maxRows: 1000, maxBytes: 2_000_000 };

export async function importQuestions(adminId: string, opts: { format: "json" | "csv"; content: string; dryRun: boolean }) {
  if (opts.content.length > IMPORT_LIMITS.maxBytes) throw new UserFacingError("That file is too large (2 MB maximum).");
  let rawRows: Record<string, unknown>[];
  try {
    if (opts.format === "csv") rawRows = parseCsv(opts.content);
    else {
      const j = JSON.parse(opts.content);
      rawRows = Array.isArray(j) ? j : Array.isArray(j?.questions) ? j.questions.map((q: Record<string, unknown>) => ({ category: j.category, ...q })) : [];
    }
  } catch {
    throw new UserFacingError(opts.format === "csv" ? "The CSV could not be read." : "The JSON could not be parsed.");
  }
  if (rawRows.length === 0) throw new UserFacingError("No questions were found in that file.");
  if (rawRows.length > IMPORT_LIMITS.maxRows) throw new UserFacingError(`Import at most ${IMPORT_LIMITS.maxRows} questions at a time.`);

  const ctx = await validationContext();
  const roleIdBySlug = new Map(ctx.roles.map((r) => [r.slug, r.id]));
  const taxonomy = await loadTaxonomy({ includeInactive: true });
  const reports: ImportRowReport[] = [];
  const accepted: { q: BankQuestionInput; category: string }[] = [];
  const existing = [...ctx.existing];

  rawRows.forEach((raw, n) => {
    const { category, input } = normaliseRow(raw, n);
    const { question, issues } = validateQuestion(input, { categorySlug: category, roleSlugs: ctx.roles.map((r) => r.slug), categories: ctx.categories, existing });
    const errors = issues.filter((i) => i.level === "error").map((i) => i.message);
    const warnings = issues.filter((i) => i.level === "warning").map((i) => i.message);
    if (!category) errors.unshift("category is required");
    const ok = errors.length === 0 && question !== undefined;
    reports.push({ index: n + 1, ok, category, subcategory: String(input.subcategory ?? ""), question: String(input.question ?? "").slice(0, 120), errors, warnings });
    if (ok && question) {
      accepted.push({ q: question, category });
      existing.push({ key: question.key, text: question.question, fingerprint: fingerprint(question.question) });
    }
  });

  let inserted = 0;
  if (!opts.dryRun && accepted.length) {
    const cats = new Map(taxonomy.categories.map((c) => [c.slug, c]));
    await db.transaction(async (tx) => {
      for (const { q, category } of accepted) {
        const cat = cats.get(category)!;
        const sub = cat.subcategories.find((s) => s.slug === q.subcategory)!;
        const [row] = await tx
          .insert(bankQuestions)
          .values({
            categoryId: cat.id,
            subcategoryId: sub.id,
            text: q.question.trim(),
            context: q.context.trim(),
            kind: q.kind as BankKind,
            difficulty: q.difficulty,
            marks: q.marks ?? DEFAULT_MARKS[q.difficulty],
            estimatedSeconds: q.seconds ?? DEFAULT_SECONDS[q.difficulty],
            explanation: q.explanation.trim(),
            fingerprint: fingerprint(q.question),
            source: "import",
          })
          .returning({ id: bankQuestions.id });
        await tx.insert(bankQuestionOptions).values(q.options.map((t, i) => ({ questionId: row.id, position: i, text: t.trim(), isCorrect: i === q.correct })));
        await tx.insert(bankQuestionSkills).values(q.skills.map((skill) => ({ questionId: row.id, skill })));
        const rids = q.roles.map((r) => roleIdBySlug.get(r)).filter((x): x is string => Boolean(x));
        if (rids.length) await tx.insert(bankQuestionRoles).values(rids.map((jobRoleId) => ({ questionId: row.id, jobRoleId })));
        inserted++;
      }
    });
    await audit(adminId, "bank.import", "bank_question", null, { format: opts.format, inserted, rejected: reports.length - accepted.length });
  }
  return { rows: reports, summary: { total: reports.length, valid: accepted.length, invalid: reports.length - accepted.length, inserted, dryRun: opts.dryRun } };
}

/* ── Duplicate and quality review ── */

export async function findDuplicateGroups(threshold = 0.78, limit = 60) {
  const rows = await db
    .select({ id: bankQuestions.id, key: bankQuestions.externalKey, text: bankQuestions.text, fp: bankQuestions.fingerprint, category: questionCategories.name })
    .from(bankQuestions)
    .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
    .where(eq(bankQuestions.isActive, true));
  const prepared = rows.map((r) => prepareText(r.text));
  const pairs: { a: (typeof rows)[number]; b: (typeof rows)[number]; score: number; exact: boolean }[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const exact = rows[i].fp === rows[j].fp;
      const score = exact ? 1 : similarityPrepared(prepared[i], prepared[j]);
      if (score >= threshold) pairs.push({ a: rows[i], b: rows[j], score, exact });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  return { scanned: rows.length, threshold, pairs: pairs.slice(0, limit).map((p) => ({ score: Math.round(p.score * 100) / 100, exact: p.exact, a: { id: p.a.id, key: p.a.key, text: p.a.text, category: p.a.category }, b: { id: p.b.id, key: p.b.key, text: p.b.text, category: p.b.category } })), total: pairs.length };
}

export type QualityFlag = "short-explanation" | "answer-length-cue" | "low-accuracy" | "too-easy" | "user-reported" | "no-roles";

export async function getQualityReport() {
  const qs = await db
    .select({ id: bankQuestions.id, key: bankQuestions.externalKey, text: bankQuestions.text, explanation: bankQuestions.explanation, served: bankQuestions.timesServed, correct: bankQuestions.timesCorrect, category: questionCategories.name })
    .from(bankQuestions)
    .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
    .where(eq(bankQuestions.isActive, true));
  const ids = qs.map((q) => q.id);
  const opts = ids.length ? await db.select().from(bankQuestionOptions).where(inArray(bankQuestionOptions.questionId, ids)) : [];
  const withRoles = new Set((ids.length ? await db.select({ id: bankQuestionRoles.questionId }).from(bankQuestionRoles) : []).map((r) => r.id));
  const reports = await db
    .select({ id: generatedQuestions.bankQuestionId, n: sql<number>`count(*)::int` })
    .from(generatedQuestions)
    .where(and(isNotNull(generatedQuestions.bankQuestionId), eq(generatedQuestions.userFlagged, true), sql`${generatedQuestions.flagResolvedAt} is null`))
    .groupBy(generatedQuestions.bankQuestionId);
  const reported = new Map(reports.map((r) => [r.id!, r.n]));

  const items = qs
    .map((q) => {
      const flags: QualityFlag[] = [];
      const o = opts.filter((x) => x.questionId === q.id);
      const right = o.find((x) => x.isCorrect);
      const others = o.filter((x) => !x.isCorrect);
      if (q.explanation.length < 60) flags.push("short-explanation");
      if (right && others.length && right.text.length > Math.max(...others.map((x) => x.text.length)) + 30) flags.push("answer-length-cue");
      if (q.served >= 15 && q.correct / q.served < 0.3) flags.push("low-accuracy");
      if (q.served >= 30 && q.correct / q.served > 0.97) flags.push("too-easy");
      if (reported.has(q.id)) flags.push("user-reported");
      if (!withRoles.has(q.id)) flags.push("no-roles");
      return { id: q.id, key: q.key, text: q.text, category: q.category, flags, served: q.served, accuracy: q.served ? Math.round((q.correct / q.served) * 1000) / 10 : null, userReports: reported.get(q.id) ?? 0 };
    })
    .filter((x) => x.flags.length > 0)
    .sort((a, b) => b.flags.length - a.flags.length || b.userReports - a.userReports);
  const counts = items.reduce<Record<string, number>>((acc, i) => (i.flags.forEach((f) => (acc[f] = (acc[f] ?? 0) + 1)), acc), {});
  return { checked: qs.length, flagged: items.length, counts, items: items.slice(0, 200) };
}

