import { createHash, randomUUID } from "node:crypto";
import { eq, inArray, isNotNull } from "drizzle-orm";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import { fingerprint } from "@/lib/ai/duplicate-detection";
import * as schema from "@/lib/db/schema";
import { readBankFile } from "./files";
import { DEFAULT_MARKS, DEFAULT_SECONDS, type BankQuestionInput } from "./schema";
import { TAXONOMY, TAXONOMY_VERSION } from "./taxonomy";
import { validateFile } from "./validate";

type Db = NeonDatabase<typeof schema>;

const chunk = <T,>(items: T[], size = 200) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** Categories and subcategories. Seeded topics are code-managed until TAXONOMY_VERSION changes; admin-created ones are never touched. */
export async function seedQuestionTaxonomy(db: Db) {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, "taxonomyVersion"));
  const stored = typeof row?.value === "number" ? row.value : 0;
  const refresh = stored < TAXONOMY_VERSION;
  for (const [ci, c] of TAXONOMY.entries()) {
    const values = { slug: c.slug, name: c.name, description: c.description, keywords: c.keywords, position: ci };
    const [cat] = refresh
      ? await db.insert(schema.questionCategories).values(values).onConflictDoUpdate({ target: schema.questionCategories.slug, set: values }).returning()
      : await db.insert(schema.questionCategories).values(values).onConflictDoNothing().returning();
    const categoryId = cat?.id ?? (await db.select().from(schema.questionCategories).where(eq(schema.questionCategories.slug, c.slug)))[0].id;
    for (const [si, s] of c.subcategories.entries()) {
      const sv = { categoryId, slug: s.slug, name: s.name, keywords: s.keywords, position: si };
      if (refresh) await db.insert(schema.questionSubcategories).values(sv).onConflictDoUpdate({ target: schema.questionSubcategories.slug, set: sv });
      else await db.insert(schema.questionSubcategories).values(sv).onConflictDoNothing();
    }
  }
  if (refresh) await db.insert(schema.appSettings).values({ key: "taxonomyVersion", value: TAXONOMY_VERSION }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value: TAXONOMY_VERSION, updatedAt: new Date() } });
}

const signature = (q: { text: string; context: string; kind: string; difficulty: number; subcategoryId: string; explanation: string; marks: number; seconds: number; options: { text: string; isCorrect: boolean }[]; skills: string[]; roles: string[] }) =>
  createHash("sha256")
    .update(JSON.stringify([q.text, q.context, q.kind, q.difficulty, q.subcategoryId, q.explanation, q.marks, q.seconds, q.options.map((o) => [o.text, o.isCorrect]), [...q.skills].sort(), [...q.roles].sort()]))
    .digest("hex");

export type SeedBankResult = { category: string; inserted: number; updated: number; unchanged: number; skippedInvalid: number; deactivated: number; messages: string[] };

/** Loads lib/question-bank/data/*.json into the database. Safe to run repeatedly. */
export async function seedQuestionBank(db: Db): Promise<SeedBankResult[]> {
  await seedQuestionTaxonomy(db);
  const cats = await db.select().from(schema.questionCategories);
  const subs = await db.select().from(schema.questionSubcategories);
  const roles = await db.select({ id: schema.jobRoles.id, slug: schema.jobRoles.slug }).from(schema.jobRoles);
  const roleIdBySlug = new Map(roles.map((r) => [r.slug, r.id]));
  const roleSlugs = roles.map((r) => r.slug);
  const results: SeedBankResult[] = [];

  for (const c of TAXONOMY) {
    const file = readBankFile(c.slug);
    if (!file) continue;
    const cat = cats.find((x) => x.slug === c.slug)!;
    const out: SeedBankResult = { category: c.slug, inserted: 0, updated: 0, unchanged: 0, skippedInvalid: 0, deactivated: 0, messages: [] };
    const report = validateFile(file, roleSlugs);
    out.skippedInvalid = file.questions.length - report.valid.length;
    for (const e of report.errors) out.messages.push(`${e.key}: ${e.message}`);

    const existing = await db.select().from(schema.bankQuestions).where(isNotNull(schema.bankQuestions.externalKey));
    const mine = existing.filter((e) => e.categoryId === cat.id);
    const byKey = new Map(mine.map((e) => [e.externalKey!, e]));
    const ids = mine.map((e) => e.id);
    const opts = ids.length ? await db.select().from(schema.bankQuestionOptions).where(inArray(schema.bankQuestionOptions.questionId, ids)) : [];
    const skills = ids.length ? await db.select().from(schema.bankQuestionSkills).where(inArray(schema.bankQuestionSkills.questionId, ids)) : [];
    const qRoles = ids.length ? await db.select().from(schema.bankQuestionRoles).where(inArray(schema.bankQuestionRoles.questionId, ids)) : [];

    const toRows = (q: BankQuestionInput, id: string) => {
      const sub = subs.find((s) => s.slug === q.subcategory)!;
      const marks = q.marks ?? DEFAULT_MARKS[q.difficulty];
      const seconds = q.seconds ?? DEFAULT_SECONDS[q.difficulty];
      const options = q.options.map((t, i) => ({ text: t.trim(), isCorrect: i === q.correct }));
      const roleIds = q.roles.map((r) => roleIdBySlug.get(r)!).filter(Boolean);
      return {
        question: { id, externalKey: q.key, categoryId: cat.id, subcategoryId: sub.id, text: q.question.trim(), context: q.context.trim(), kind: q.kind as schema.BankKind, difficulty: q.difficulty, marks, estimatedSeconds: seconds, explanation: q.explanation.trim(), fingerprint: fingerprint(q.question), source: "seed" as const },
        options, skills: q.skills, roleIds,
        sig: signature({ text: q.question.trim(), context: q.context.trim(), kind: q.kind, difficulty: q.difficulty, subcategoryId: sub.id, explanation: q.explanation.trim(), marks, seconds, options, skills: q.skills, roles: roleIds }),
      };
    };
    const children = (id: string, r: ReturnType<typeof toRows>) => ({
      options: r.options.map((o, i) => ({ id: randomUUID(), questionId: id, position: i, text: o.text, isCorrect: o.isCorrect })),
      skills: r.skills.map((skill) => ({ questionId: id, skill })),
      roles: r.roleIds.map((jobRoleId) => ({ questionId: id, jobRoleId })),
    });

    const fresh: ReturnType<typeof toRows>[] = [];
    const seenKeys = new Set<string>();
    for (const q of report.valid) {
      seenKeys.add(q.key);
      const found = byKey.get(q.key);
      if (!found) {
        fresh.push(toRows(q, randomUUID()));
        continue;
      }
      if (found.editedByAdmin) {
        out.unchanged++;
        continue;
      }
      const rows = toRows(q, found.id);
      const current = signature({
        text: found.text, context: found.context, kind: found.kind, difficulty: found.difficulty, subcategoryId: found.subcategoryId, explanation: found.explanation, marks: found.marks, seconds: found.estimatedSeconds,
        options: opts.filter((o) => o.questionId === found.id).sort((a, b) => a.position - b.position).map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
        skills: skills.filter((s) => s.questionId === found.id).map((s) => s.skill),
        roles: qRoles.filter((r) => r.questionId === found.id).map((r) => r.jobRoleId),
      });
      if (current === rows.sig && found.isActive) {
        out.unchanged++;
        continue;
      }
      const { id: _id, ...patch } = rows.question;
      await db.transaction(async (tx) => {
        await tx.update(schema.bankQuestions).set({ ...patch, isActive: true }).where(eq(schema.bankQuestions.id, found.id));
        await tx.delete(schema.bankQuestionOptions).where(eq(schema.bankQuestionOptions.questionId, found.id));
        await tx.delete(schema.bankQuestionSkills).where(eq(schema.bankQuestionSkills.questionId, found.id));
        await tx.delete(schema.bankQuestionRoles).where(eq(schema.bankQuestionRoles.questionId, found.id));
        const ch = children(found.id, rows);
        await tx.insert(schema.bankQuestionOptions).values(ch.options);
        await tx.insert(schema.bankQuestionSkills).values(ch.skills);
        if (ch.roles.length) await tx.insert(schema.bankQuestionRoles).values(ch.roles);
      });
      out.updated++;
    }

    for (const batch of chunk(fresh, 60)) {
      await db.transaction(async (tx) => {
        await tx.insert(schema.bankQuestions).values(batch.map((r) => r.question));
        const all = batch.map((r) => children(r.question.id, r));
        await tx.insert(schema.bankQuestionOptions).values(all.flatMap((a) => a.options));
        await tx.insert(schema.bankQuestionSkills).values(all.flatMap((a) => a.skills)).onConflictDoNothing();
        const rr = all.flatMap((a) => a.roles);
        if (rr.length) await tx.insert(schema.bankQuestionRoles).values(rr).onConflictDoNothing();
      });
      out.inserted += batch.length;
    }

    // A seeded question removed from its file is retired (kept for history), never deleted.
    for (const e of mine) {
      if (!seenKeys.has(e.externalKey!) && e.isActive && e.source === "seed" && !e.editedByAdmin) {
        await db.update(schema.bankQuestions).set({ isActive: false }).where(eq(schema.bankQuestions.id, e.id));
        out.deactivated++;
      }
    }
    results.push(out);
  }
  return results;
}
