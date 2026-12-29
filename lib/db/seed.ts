import { eq, sql } from "drizzle-orm";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";
import { STAGE_BANK_CONFIG } from "@/lib/question-bank/taxonomy";
import { seedQuestionBank } from "@/lib/question-bank/seed-bank";
import { DEFAULT_SETTINGS, SEED_ACHIEVEMENTS, SEED_INDUSTRIES, SEED_RESOURCES, SEED_STAGES } from "./seed-data";

type Db = NeonDatabase<typeof schema>;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Idempotent: inserts reference data that is missing and never overwrites administrator edits. */
export async function seedReferenceData(db: Db) {
  for (const st of SEED_STAGES) {
    await db
      .insert(schema.assessmentStages)
      .values({ id: `stage-${st.key}`, ...st })
      .onConflictDoNothing();
  }
  for (const a of SEED_ACHIEVEMENTS) {
    await db
      .insert(schema.achievements)
      .values({ id: `ach-${a.key}`, ...a })
      .onConflictDoNothing();
  }
  for (const r of SEED_RESOURCES) {
    await db
      .insert(schema.learningResources)
      .values({ id: `res-${slug(r.title)}`.slice(0, 60), ...r })
      .onConflictDoNothing();
  }
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.insert(schema.appSettings).values({ key, value }).onConflictDoNothing();
  }

  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.industries);
  if (n > 0) {
    await seedBankAndUpgradeStages(db); // The role library is administrator-owned once it exists.
    return;
  }

  for (const ind of SEED_INDUSTRIES) {
    const industryId = `ind-${slug(ind.name)}`;
    await db.insert(schema.industries).values({ id: industryId, name: ind.name, slug: slug(ind.name) }).onConflictDoNothing();
    for (const role of ind.roles) {
      const roleId = `role-${slug(role.title)}`;
      await db
        .insert(schema.jobRoles)
        .values({ id: roleId, industryId, title: role.title, slug: slug(role.title), description: role.description })
        .onConflictDoNothing();
      for (const [name, essential, proficiency, kind, why] of role.requirements) {
        const compSlug = slug(name);
        await db
          .insert(schema.competencies)
          .values({ id: `comp-${compSlug}`, name, slug: compSlug, category: kind === "tool" ? "tool" : "technical" })
          .onConflictDoNothing();
        const [comp] = await db.select({ id: schema.competencies.id }).from(schema.competencies).where(eq(schema.competencies.slug, compSlug));
        await db
          .insert(schema.roleRequirements)
          .values({
            id: `req-${slug(role.title)}-${compSlug}`.slice(0, 120),
            jobRoleId: roleId,
            competencyId: comp?.id,
            name,
            kind: kind ?? "skill",
            importance: "required",
            essential: essential === 1,
            requiredProficiency: proficiency,
            whyItMatters: why ?? "",
          })
          .onConflictDoNothing();
      }
    }
  }
  await seedBankAndUpgradeStages(db); // roles now exist, so bank questions can be tagged to them
}

/**
 * Question bank content, plus a one-time switch of stage templates that predate the bank to
 * database-driven questions. Existing user data is untouched; stages edited later by an administrator are not reset again.
 */
async function seedBankAndUpgradeStages(db: Db) {
  await seedQuestionBank(db);
  const [flag] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, "bankStagesV1"));
  if (flag) return;
  for (const [key, cfg] of Object.entries(STAGE_BANK_CONFIG)) {
    await db
      .update(schema.assessmentStages)
      .set({ questionSource: "bank", bankKinds: cfg.kinds, questionCount: cfg.questionCount, timeLimitMinutes: cfg.timeLimitMinutes, baseDifficulty: cfg.baseDifficulty, questionMix: { mcq_single: cfg.questionCount }, updatedAt: new Date() })
      .where(eq(schema.assessmentStages.key, key as schema.StageKey));
  }
  await db.insert(schema.appSettings).values({ key: "bankStagesV1", value: true }).onConflictDoNothing();
}
