import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import {
  assessmentAttempts,
  bankQuestionOptions,
  bankQuestionRoles,
  bankQuestions,
  generatedQuestions,
  questionCategories,
  questionOptions,
  questionSubcategories,
  userTopicPerformance,
  type BankKind,
  type BlueprintSlot,
  type PracticeScope,
} from "@/lib/db/schema";
import { normalizeText } from "@/lib/ai/sanitize";
import { UserFacingError } from "@/lib/cv/extract";
import { buildBlueprint } from "@/lib/scoring/adaptive";
import { matchTopics, topicsClaimedByCv, topicsForRequirements, type RequirementTopics, type TopicTaxonomy } from "@/lib/question-bank/relevance";
import { levelFromTarget, pickForSlots, secureRng, shuffle, splitCount, type Level, type PoolQuestion, type Rng, type ServedMap, type Slot } from "@/lib/question-bank/select";
import { LEVEL_LABEL } from "@/lib/question-bank/taxonomy";
import type { TargetMatch } from "@/lib/db/schema";
import type { CompetencyHistory } from "@/lib/scoring/adaptive";

export const BANK_PROMPT_VERSION = "bank@1";

/* ── Loading ── */

export type FullTaxonomy = {
  categories: {
    id: string;
    slug: string;
    name: string;
    description: string;
    isActive: boolean;
    keywords: string[];
    subcategories: { id: string; slug: string; name: string; keywords: string[]; isActive: boolean }[];
  }[];
};

export async function loadTaxonomy(opts: { includeInactive?: boolean } = {}): Promise<FullTaxonomy> {
  const cats = await db.select().from(questionCategories).orderBy(asc(questionCategories.position), asc(questionCategories.name));
  const subs = await db.select().from(questionSubcategories).orderBy(asc(questionSubcategories.position), asc(questionSubcategories.name));
  return {
    categories: cats
      .filter((c) => opts.includeInactive || c.isActive)
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        isActive: c.isActive,
        keywords: c.keywords,
        subcategories: subs.filter((s) => s.categoryId === c.id && (opts.includeInactive || s.isActive)).map((s) => ({ id: s.id, slug: s.slug, name: s.name, keywords: s.keywords, isActive: s.isActive })),
      })),
  };
}

export async function loadPool(): Promise<PoolQuestion[]> {
  const rows = await db
    .select({ id: bankQuestions.id, categorySlug: questionCategories.slug, subcategorySlug: questionSubcategories.slug, difficulty: bankQuestions.difficulty, kind: bankQuestions.kind })
    .from(bankQuestions)
    .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
    .innerJoin(questionSubcategories, eq(questionSubcategories.id, bankQuestions.subcategoryId))
    .where(and(eq(bankQuestions.isActive, true), eq(questionCategories.isActive, true), eq(questionSubcategories.isActive, true)));
  const roles = await db.select().from(bankQuestionRoles);
  const byQ = new Map<string, string[]>();
  for (const r of roles) byQ.set(r.questionId, [...(byQ.get(r.questionId) ?? []), r.jobRoleId]);
  return rows.map((r) => ({ ...r, difficulty: (r.difficulty >= 3 ? 3 : r.difficulty <= 1 ? 1 : 2) as Level, roleIds: byQ.get(r.id) ?? [] }));
}

/**
 * Which bank questions this user has already been shown (in any stage or practice attempt).
 * Questions shown in the user's last three attempts count as "recent" and are reused only when
 * nothing fresher fits; older ones rotate back in, longest-unseen first.
 */
export async function loadServed(userId: string): Promise<ServedMap> {
  const rows = await db
    .select({ id: generatedQuestions.bankQuestionId, last: sql<Date>`max(${generatedQuestions.createdAt})`, n: sql<number>`count(*)::int` })
    .from(generatedQuestions)
    .where(and(eq(generatedQuestions.userId, userId), isNotNull(generatedQuestions.bankQuestionId)))
    .groupBy(generatedQuestions.bankQuestionId);
  const latest = await db.select({ id: assessmentAttempts.id }).from(assessmentAttempts).where(eq(assessmentAttempts.userId, userId)).orderBy(desc(assessmentAttempts.createdAt)).limit(3);
  const recentRows = latest.length
    ? await db.select({ id: generatedQuestions.bankQuestionId }).from(generatedQuestions).where(and(inArray(generatedQuestions.attemptId, latest.map((a) => a.id)), isNotNull(generatedQuestions.bankQuestionId)))
    : [];
  const recent = new Set(recentRows.map((r) => r.id!));
  return new Map(rows.map((r) => [r.id!, { lastServedAt: new Date(r.last).getTime(), count: r.n, recent: recent.has(r.id!) }]));
}

/* ── Materialising picked questions ── */

export type MaterializedQuestion = {
  bankQuestionId: string;
  categorySlug: string;
  subcategorySlug: string;
  competency: string;
  essential: boolean;
  difficulty: number; // 1-5 scale used by the rest of the app
  level: Level;
  marks: number;
  seconds: number;
  text: string;
  context: string;
  explanation: string;
  fingerprint: string;
  options: { text: string; isCorrect: boolean }[]; // already shuffled
};

const SCALE: Record<Level, number> = { 1: 1, 2: 3, 3: 5 };

async function materialize(picks: { questionId: string; competency: string; essential: boolean; categorySlug: string; subcategorySlug: string }[], rng: Rng): Promise<MaterializedQuestion[]> {
  if (picks.length === 0) return [];
  const ids = picks.map((p) => p.questionId);
  const qs = await db.select().from(bankQuestions).where(inArray(bankQuestions.id, ids));
  const opts = await db.select().from(bankQuestionOptions).where(inArray(bankQuestionOptions.questionId, ids)).orderBy(asc(bankQuestionOptions.position));
  const byId = new Map(qs.map((q) => [q.id, q]));
  const out: MaterializedQuestion[] = [];
  for (const p of picks) {
    const q = byId.get(p.questionId);
    if (!q) continue;
    const options = opts.filter((o) => o.questionId === q.id).map((o) => ({ text: o.text, isCorrect: o.isCorrect }));
    // A question without exactly one correct option must never reach a candidate.
    if (options.length < 2 || options.filter((o) => o.isCorrect).length !== 1) continue;
    const level = (q.difficulty >= 3 ? 3 : q.difficulty <= 1 ? 1 : 2) as Level;
    out.push({
      bankQuestionId: q.id,
      categorySlug: p.categorySlug,
      subcategorySlug: p.subcategorySlug,
      competency: p.competency,
      essential: p.essential,
      difficulty: SCALE[level],
      level,
      marks: q.marks,
      seconds: q.estimatedSeconds,
      text: q.text,
      context: q.context,
      explanation: q.explanation,
      fingerprint: q.fingerprint,
      options: shuffle(options, rng),
    });
  }
  return out;
}

/** Writes the chosen questions into the attempt as an immutable snapshot (so later bank edits never change a past attempt). */
export async function insertAttemptQuestions(tx: Tx, args: { attemptId: string; userId: string; targetId: string; questions: MaterializedQuestion[] }) {
  for (let i = 0; i < args.questions.length; i++) {
    const q = args.questions[i];
    const [row] = await tx
      .insert(generatedQuestions)
      .values({
        attemptId: args.attemptId,
        userId: args.userId,
        targetId: args.targetId,
        position: i,
        type: "mcq_single",
        text: q.text,
        context: q.context,
        competency: q.competency,
        essential: q.essential,
        difficulty: q.difficulty,
        maxMarks: q.marks,
        estimatedSeconds: q.seconds,
        jobRequirement: q.competency,
        answerKey: { kind: "options" },
        explanation: q.explanation,
        fingerprint: q.fingerprint,
        normalizedText: normalizeText(q.text),
        promptVersion: BANK_PROMPT_VERSION,
        bankQuestionId: q.bankQuestionId,
        categorySlug: q.categorySlug,
        subcategorySlug: q.subcategorySlug,
      })
      .returning({ id: generatedQuestions.id });
    await tx.insert(questionOptions).values(q.options.map((o, idx) => ({ questionId: row.id, position: idx, text: o.text, isCorrect: o.isCorrect })));
  }
}

/* ── Stage selection ── */

export type StageSelectionInput = {
  userId: string;
  targetRoleId: string | null;
  requirements: { name: string; essential: boolean }[];
  questionCount: number;
  baseDifficulty: number;
  kinds: BankKind[];
  history: Record<string, CompetencyHistory | undefined>;
  experienceLevel: string | null;
  previousDifficultyTarget: number | null;
  theoryPercent?: number | null;
  appliedPercent?: number | null;
  match: TargetMatch | null;
  cvSkills: string[];
  /** Adds the communication and HR categories as fallbacks (interview-style stages). */
  includePeopleSkills: boolean;
  rng?: Rng;
};

export type Coverage = { mappedRequirements: string[]; unmappedRequirements: string[]; requested: number; filled: number; repeated: number; fallback: number };

export async function selectForStage(input: StageSelectionInput) {
  const rng = input.rng ?? secureRng;
  const taxonomy = await loadTaxonomy();
  const { mapped, unmapped } = topicsForRequirements(input.requirements, taxonomy);
  if (mapped.length === 0) {
    const cats = taxonomy.categories.map((c) => c.name).join(", ");
    throw new UserFacingError(
      `The question bank does not cover the skills required for this role yet (${input.requirements.slice(0, 4).map((r) => r.name).join(", ")}…). It currently covers: ${cats}. You can still use the Practice Center for those subjects.`,
    );
  }
  // Claimed skills are verified first: requirements the CV already says it meets get extra weight.
  const claimed = topicsClaimedByCv(input.cvSkills, taxonomy);
  const boost: Record<string, number> = {};
  for (const m of mapped) {
    const item = input.match?.items.find((i) => i.name === m.name);
    if (item?.status === "matched") boost[m.name] = 0.6;
    else if (item?.status === "partial") boost[m.name] = 0.4;
    else if (m.subcategorySlugs.some((s) => claimed.has(s))) boost[m.name] = 0.4;
  }
  const { slots: blueprint, difficultyTarget } = buildBlueprint({
    questionCount: input.questionCount,
    questionMix: { mcq_single: input.questionCount },
    baseDifficulty: input.baseDifficulty,
    competencies: mapped.map((m) => ({ name: m.name, essential: m.essential })),
    history: input.history,
    experienceLevel: input.experienceLevel,
    previousDifficultyTarget: input.previousDifficultyTarget,
    theoryPercent: input.theoryPercent,
    appliedPercent: input.appliedPercent,
    boost,
  });
  const byName = new Map<string, RequirementTopics>(mapped.map((m) => [m.name, m]));
  const slots: Slot[] = blueprint.map((b) => ({ competency: b.competency, essential: b.essential, subcategorySlugs: byName.get(b.competency)!.subcategorySlugs, level: levelFromTarget(b.difficulty, rng) }));

  const pool = await loadPool();
  const served = await loadServed(input.userId);
  const roleCats = [...new Set(mapped.flatMap((m) => m.categorySlugs))];
  const picks = pickForSlots(pool, slots, { kinds: input.kinds, served, targetRoleId: input.targetRoleId, rng, fallbackCategorySlugs: input.includePeopleSkills ? [...roleCats, "business-communication", "hr"] : roleCats });
  const filled = picks.filter((p): p is NonNullable<typeof p> => p !== null);

  const need = Math.max(5, Math.ceil(input.questionCount * 0.6));
  if (filled.length < need) {
    throw new UserFacingError(`The question bank has only ${filled.length} suitable questions for this stage and role so far (${need} are needed). An administrator can add more questions; meanwhile you can practise related topics in the Practice Center.`);
  }

  // Fallback picks belong to the role's wider categories; label them with a requirement from the same category.
  const labelFor = (cat: string, fallbackName: string) => mapped.find((m) => m.categorySlugs.includes(cat))?.name ?? fallbackName;
  const questions = await materialize(
    filled.map((p) => ({ questionId: p.question.id, competency: p.fallback && !byName.get(p.competency)?.categorySlugs.includes(p.question.categorySlug) ? labelFor(p.question.categorySlug, p.competency) : p.competency, essential: p.essential, categorySlug: p.question.categorySlug, subcategorySlug: p.question.subcategorySlug })),
    rng,
  );
  const ordered = shuffle(questions, rng);
  const finalBlueprint: BlueprintSlot[] = ordered.map((q, i) => ({ slot: i, competency: q.competency, type: "mcq_single", difficulty: q.difficulty, marks: q.marks, essential: q.essential }));
  const coverage: Coverage = {
    mappedRequirements: mapped.map((m) => m.name),
    unmappedRequirements: unmapped,
    requested: input.questionCount,
    filled: ordered.length,
    repeated: filled.filter((p) => p.tier === 2).length,
    fallback: filled.filter((p) => p.fallback).length,
  };
  return { questions: ordered, blueprint: finalBlueprint, difficultyTarget, coverage };
}

/* ── Practice selection ── */

export type PracticeInput = {
  userId: string;
  targetRoleId: string | null;
  requirements: { name: string; essential: boolean }[];
  scope: PracticeScope;
  rng?: Rng;
};

export const PRACTICE_LIMITS = { min: 3, max: 40, default: 10 };

export async function selectForPractice(input: PracticeInput) {
  const rng = input.rng ?? secureRng;
  const taxonomy = await loadTaxonomy();
  const scope = input.scope;
  const count = Math.round(Math.min(PRACTICE_LIMITS.max, Math.max(PRACTICE_LIMITS.min, scope.count || PRACTICE_LIMITS.default)));
  const levels = (scope.levels?.length ? scope.levels : [1, 2, 3]) as Level[];
  const allSubs = taxonomy.categories.flatMap((c) => c.subcategories.map((s) => ({ ...s, categorySlug: c.slug, categoryName: c.name })));
  const { mapped } = topicsForRequirements(input.requirements, taxonomy);
  const roleCats = new Set(mapped.flatMap((m) => m.categorySlugs));

  let subs: typeof allSubs;
  let label: string;
  let note: string | null = null;
  if (scope.mode === "subcategory") {
    subs = allSubs.filter((s) => s.slug === scope.subcategorySlug);
    if (!subs.length) throw new UserFacingError("Choose a topic that exists in the question bank.");
    label = subs[0].name;
  } else if (scope.mode === "category") {
    subs = allSubs.filter((s) => s.categorySlug === scope.categorySlug);
    if (!subs.length) throw new UserFacingError("Choose a category that exists in the question bank.");
    label = subs[0].categoryName;
  } else if (scope.mode === "weak") {
    const perf = await getTopicPerformance(input.userId);
    const weak = perf.filter((p) => p.questions >= 3 && p.percent < 75).sort((a, b) => a.percent - b.percent).slice(0, 4);
    if (weak.length) {
      subs = weak.map((w) => allSubs.find((s) => s.slug === w.subcategorySlug)).filter((s): s is NonNullable<typeof s> => Boolean(s));
      label = "Weak areas";
    } else {
      subs = allSubs.filter((s) => (roleCats.size ? roleCats.has(s.categorySlug) : true));
      label = "Mixed practice";
      note = "You have no weak topics recorded yet (a topic needs at least three answered questions), so this set is a mix across your target role's subjects.";
    }
  } else {
    subs = allSubs.filter((s) => (roleCats.size ? roleCats.has(s.categorySlug) : true));
    label = "Mixed practice";
  }

  const counts = splitCount(count, subs.map(() => 1));
  const subSlots: Slot[] = [];
  const order = shuffle(subs.map((s, i) => ({ s, n: counts[i] })), rng);
  for (const { s, n } of order) {
    for (let k = 0; k < n; k++) {
      const req = mapped.find((m) => m.subcategorySlugs.includes(s.slug));
      subSlots.push({ competency: req?.name ?? s.name, essential: false, subcategorySlugs: [s.slug], level: levels[Math.floor(rng() * levels.length)] });
    }
  }
  // Practice honours the chosen levels strictly: filter the pool instead of merely preferring them.
  const pool = (await loadPool()).filter((q) => levels.includes(q.difficulty));
  const served = await loadServed(input.userId);
  const picks = pickForSlots(pool, subSlots, { kinds: [], served, targetRoleId: input.targetRoleId, rng });
  let filled = picks.filter((p): p is NonNullable<typeof p> => p !== null);

  // Top up from the same subjects if a topic ran dry, so the set reaches the requested size where the bank allows.
  if (filled.length < count) {
    const have = new Set(filled.map((p) => p.question.id));
    const extraSlots: Slot[] = Array.from({ length: count - filled.length }, (_, i) => ({ competency: subSlots[i % subSlots.length].competency, essential: false, subcategorySlugs: subs.map((s) => s.slug), level: levels[0] }));
    const more = pickForSlots(pool.filter((q) => !have.has(q.id)), extraSlots, { kinds: [], served, targetRoleId: input.targetRoleId, rng });
    filled = [...filled, ...more.filter((p): p is NonNullable<typeof p> => p !== null)];
  }
  if (filled.length < PRACTICE_LIMITS.min) {
    throw new UserFacingError("There are not enough questions for that selection yet. Try a wider category, more levels, or a different topic.");
  }
  const questions = await materialize(
    filled.map((p) => ({ questionId: p.question.id, competency: p.competency, essential: false, categorySlug: p.question.categorySlug, subcategorySlug: p.question.subcategorySlug })),
    rng,
  );
  const ordered = shuffle(questions, rng);
  const totalSeconds = ordered.reduce((s, q) => s + q.seconds, 0);
  return {
    questions: ordered,
    label,
    note,
    shortBy: Math.max(0, count - ordered.length),
    timeLimitMinutes: scope.timed ? Math.max(5, Math.ceil((totalSeconds * 1.25) / 60)) : null,
    scope: { ...scope, count, levels: levels.length === 3 ? [] : levels } as PracticeScope,
    levelsLabel: levels.length === 3 ? "All levels" : levels.map((l) => LEVEL_LABEL[l]).join(", "),
  };
}

/* ── Topic performance (weak areas) ── */

export type TopicRow = { categorySlug: string; categoryName: string; subcategorySlug: string; subcategoryName: string; questions: number; correct: number; percent: number; officialQuestions: number; practiceQuestions: number; lastAttemptAt: Date | null };

export async function getTopicPerformance(userId: string): Promise<TopicRow[]> {
  const rows = await db.select().from(userTopicPerformance).where(eq(userTopicPerformance.userId, userId));
  if (rows.length === 0) return [];
  const taxonomy = await loadTaxonomy({ includeInactive: true });
  const names = new Map<string, { cat: string; sub: string }>();
  for (const c of taxonomy.categories) for (const s of c.subcategories) names.set(`${c.slug}/${s.slug}`, { cat: c.name, sub: s.name });
  return rows
    .map((r) => {
      const n = names.get(`${r.categorySlug}/${r.subcategorySlug}`);
      const questions = r.officialQuestions + r.practiceQuestions;
      const correct = r.officialCorrect + r.practiceCorrect;
      return {
        categorySlug: r.categorySlug,
        categoryName: n?.cat ?? r.categorySlug,
        subcategorySlug: r.subcategorySlug,
        subcategoryName: n?.sub ?? r.subcategorySlug,
        questions,
        correct,
        percent: questions ? Math.round((correct / questions) * 1000) / 10 : 0,
        officialQuestions: r.officialQuestions,
        practiceQuestions: r.practiceQuestions,
        lastAttemptAt: r.lastAttemptAt,
      };
    })
    .sort((a, b) => a.percent - b.percent || b.questions - a.questions);
}

/** Records a graded attempt against the user's per-topic totals and the bank's usage statistics. */
export async function recordAttemptTopics(args: { userId: string; kind: "stage" | "practice"; items: { bankQuestionId: string | null; categorySlug: string | null; subcategorySlug: string | null; awarded: number; maxMarks: number }[] }) {
  const items = args.items.filter((i) => i.categorySlug && i.subcategorySlug);
  const agg = new Map<string, { cat: string; sub: string; n: number; ok: number }>();
  for (const i of items) {
    const key = `${i.categorySlug}/${i.subcategorySlug}`;
    const e = agg.get(key) ?? { cat: i.categorySlug!, sub: i.subcategorySlug!, n: 0, ok: 0 };
    e.n++;
    if (i.awarded >= i.maxMarks - 1e-9) e.ok++;
    agg.set(key, e);
  }
  const official = args.kind === "stage";
  for (const e of agg.values()) {
    await db
      .insert(userTopicPerformance)
      .values({ userId: args.userId, categorySlug: e.cat, subcategorySlug: e.sub, officialQuestions: official ? e.n : 0, officialCorrect: official ? e.ok : 0, practiceQuestions: official ? 0 : e.n, practiceCorrect: official ? 0 : e.ok, lastAttemptAt: new Date() })
      .onConflictDoUpdate({
        target: [userTopicPerformance.userId, userTopicPerformance.categorySlug, userTopicPerformance.subcategorySlug],
        set: official
          ? { officialQuestions: sql`${userTopicPerformance.officialQuestions} + ${e.n}`, officialCorrect: sql`${userTopicPerformance.officialCorrect} + ${e.ok}`, lastAttemptAt: new Date() }
          : { practiceQuestions: sql`${userTopicPerformance.practiceQuestions} + ${e.n}`, practiceCorrect: sql`${userTopicPerformance.practiceCorrect} + ${e.ok}`, lastAttemptAt: new Date() },
      });
  }
  for (const i of items) {
    if (!i.bankQuestionId) continue;
    await db
      .update(bankQuestions)
      .set({ timesServed: sql`${bankQuestions.timesServed} + 1`, timesCorrect: sql`${bankQuestions.timesCorrect} + ${i.awarded >= i.maxMarks - 1e-9 ? 1 : 0}` })
      .where(eq(bankQuestions.id, i.bankQuestionId));
  }
}

/** Topic breakdown for one attempt (results page). */
export async function getAttemptTopics(attemptId: string) {
  const rows = await db
    .select({ categorySlug: generatedQuestions.categorySlug, subcategorySlug: generatedQuestions.subcategorySlug, id: generatedQuestions.id, maxMarks: generatedQuestions.maxMarks })
    .from(generatedQuestions)
    .where(and(eq(generatedQuestions.attemptId, attemptId), isNotNull(generatedQuestions.subcategorySlug)));
  return rows;
}

/** Practice sets a given requirement should send the user to (used by skill-gap and roadmap links). */
export async function practiceLinkForRequirement(requirementName: string): Promise<{ categorySlug: string; subcategorySlug: string | null } | null> {
  const taxonomy = await loadTaxonomy();
  const m = matchTopics(requirementName, taxonomy)[0];
  if (!m) return null;
  return { categorySlug: m.categorySlug, subcategorySlug: m.subcategorySlugs.length === 1 ? m.subcategorySlugs[0] : null };
}

/** What the bank can serve right now: active questions per category and topic, split by level. Used by the Practice Center. */
export async function getBankCatalog() {
  const taxonomy = await loadTaxonomy();
  const rows = await db
    .select({ cat: questionCategories.slug, sub: questionSubcategories.slug, difficulty: bankQuestions.difficulty, n: sql<number>`count(*)::int` })
    .from(bankQuestions)
    .innerJoin(questionCategories, eq(questionCategories.id, bankQuestions.categoryId))
    .innerJoin(questionSubcategories, eq(questionSubcategories.id, bankQuestions.subcategoryId))
    .where(and(eq(bankQuestions.isActive, true), eq(questionCategories.isActive, true), eq(questionSubcategories.isActive, true)))
    .groupBy(questionCategories.slug, questionSubcategories.slug, bankQuestions.difficulty);
  const level = (d: number) => (d >= 3 ? 3 : d <= 1 ? 1 : 2) as 1 | 2 | 3;
  return taxonomy.categories
    .map((c) => {
      const subs = c.subcategories.map((s) => {
        const mine = rows.filter((r) => r.cat === c.slug && r.sub === s.slug);
        const byLevel = { 1: 0, 2: 0, 3: 0 } as Record<1 | 2 | 3, number>;
        for (const r of mine) byLevel[level(r.difficulty)] += r.n;
        return { slug: s.slug, name: s.name, total: byLevel[1] + byLevel[2] + byLevel[3], byLevel };
      });
      const byLevel = { 1: 0, 2: 0, 3: 0 } as Record<1 | 2 | 3, number>;
      for (const s of subs) for (const l of [1, 2, 3] as const) byLevel[l] += s.byLevel[l];
      return { slug: c.slug, name: c.name, description: c.description, total: byLevel[1] + byLevel[2] + byLevel[3], byLevel, subcategories: subs.filter((s) => s.total > 0) };
    })
    .filter((c) => c.total > 0);
}
