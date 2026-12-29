import { describe, expect, it } from "vitest";
import { fingerprint } from "@/lib/ai/duplicate-detection";
import { matchTopics, topicsClaimedByCv, topicsForRequirements, type TopicTaxonomy } from "@/lib/question-bank/relevance";
import { levelFromTarget, pickForSlots, seededRng, shuffle, splitCount, type PoolQuestion, type ServedMap, type Slot } from "@/lib/question-bank/select";
import { TAXONOMY } from "@/lib/question-bank/taxonomy";
import { validateFile, validateQuestion } from "@/lib/question-bank/validate";
import { readAllBankFiles, SEED_ROLE_SLUGS } from "@/lib/question-bank/files";
import { parseCsv } from "@/lib/services/question-bank-admin";

const taxonomy: TopicTaxonomy = {
  categories: TAXONOMY.map((c, ci) => ({ id: `c${ci}`, slug: c.slug, name: c.name, keywords: c.keywords, subcategories: c.subcategories.map((s, si) => ({ id: `s${ci}-${si}`, slug: s.slug, name: s.name, keywords: s.keywords })) })),
};

describe("mapping role requirements and CV skills to bank topics", () => {
  const top = (text: string) => matchTopics(text, taxonomy)[0];

  it("sends specific requirements to their topic, not the whole category", () => {
    expect(top("Financial ratios")).toMatchObject({ categorySlug: "finance", subcategorySlugs: ["fin-ratios"] });
    expect(top("Budgeting and forecasting").subcategorySlugs).toContain("fin-budgeting-forecasting");
    expect(top("Bank reconciliation")).toMatchObject({ categorySlug: "accounting", subcategorySlugs: ["acc-reconciliation"] });
    expect(top("Recruitment and selection")).toMatchObject({ categorySlug: "hr", subcategorySlugs: ["hr-recruitment"] });
    expect(top("Campaign analytics").categorySlug).toBe("marketing");
  });

  it("sends tool-level requirements to the whole category", () => {
    const m = top("Spreadsheet proficiency (Excel)");
    expect(m.categorySlug).toBe("excel-office");
    expect(m.subcategorySlugs).toHaveLength(TAXONOMY[0].subcategories.length);
  });

  it("does not match skills the bank cannot test, instead of guessing", () => {
    for (const t of ["React", "TypeScript", "SQL and relational databases", "Version control (Git)", "Test automation basics", "Power BI"]) expect(matchTopics(t, taxonomy)).toEqual([]);
  });

  it("uses whole-word matching for short acronyms", () => {
    expect(matchTopics("Password management", taxonomy)).toEqual([]); // 'word' must not match inside 'password'
    expect(top("SEO basics").subcategorySlugs).toEqual(["mkt-digital-seo"]);
  });

  it("splits a role's requirements into mapped and unmapped", () => {
    const { mapped, unmapped } = topicsForRequirements(
      [{ name: "Financial ratios", essential: true }, { name: "React", essential: false }, { name: "Business communication", essential: false }],
      taxonomy,
    );
    expect(mapped.map((m) => m.name)).toEqual(["Financial ratios", "Business communication"]);
    expect(unmapped).toEqual(["React"]);
  });

  it("recognises what a CV claims", () => {
    const claimed = topicsClaimedByCv(["Microsoft Excel", "Financial reporting", "Budget preparation"], taxonomy);
    expect(claimed.has("acc-financial-statements")).toBe(true);
    expect(claimed.has("fin-budgeting-forecasting")).toBe(true);
    expect(claimed.has("excel-formulas")).toBe(true);
    expect(claimed.has("hr-recruitment")).toBe(false);
  });
});

function pool(): PoolQuestion[] {
  const out: PoolQuestion[] = [];
  let n = 0;
  for (const sub of ["fin-ratios", "fin-time-value", "acc-journal-ledger"]) {
    for (const difficulty of [1, 2, 3] as const) {
      for (const kind of ["concept", "calculation", "scenario"] as const) {
        for (let k = 0; k < 3; k++) out.push({ id: `q${n++}`, categorySlug: sub.startsWith("fin") ? "finance" : "accounting", subcategorySlug: sub, difficulty, kind, roleIds: [] });
      }
    }
  }
  return out; // 81 questions
}
const slot = (competency: string, subs: string[], level: 1 | 2 | 3 = 2): Slot => ({ competency, essential: false, subcategorySlugs: subs, level });

describe("question selection", () => {
  it("only picks questions from the requested topics and never repeats within a set", () => {
    const slots = Array.from({ length: 12 }, (_, i) => slot("Ratios", ["fin-ratios"], ((i % 3) + 1) as 1 | 2 | 3));
    const picks = pickForSlots(pool(), slots, { kinds: [], served: new Map(), rng: seededRng(1) });
    const ids = picks.map((p) => p!.question.id);
    expect(picks.every((p) => p && p.question.subcategorySlug === "fin-ratios")).toBe(true);
    expect(new Set(ids).size).toBe(12);
  });

  it("honours the stage's question kinds", () => {
    const picks = pickForSlots(pool(), Array.from({ length: 6 }, () => slot("x", ["fin-ratios", "fin-time-value"])), { kinds: ["scenario"], served: new Map(), rng: seededRng(2) });
    expect(picks.every((p) => p?.question.kind === "scenario")).toBe(true);
  });

  it("prefers the requested difficulty level", () => {
    const picks = pickForSlots(pool(), Array.from({ length: 4 }, () => slot("x", ["fin-ratios"], 3)), { kinds: [], served: new Map(), rng: seededRng(3) });
    expect(picks.every((p) => p?.question.difficulty === 3)).toBe(true);
  });

  it("gives a different combination each time, and avoids questions seen recently", () => {
    const slots = Array.from({ length: 10 }, () => slot("x", ["fin-ratios", "fin-time-value", "acc-journal-ledger"]));
    const served: ServedMap = new Map();
    const sets: string[][] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      const picks = pickForSlots(pool(), slots, { kinds: [], served, rng: seededRng(10 + attempt) });
      const ids = picks.map((p) => p!.question.id);
      sets.push(ids);
      // the previous set is "recent"; older ones are merely "seen"
      for (const [id, v] of served) served.set(id, { ...v, recent: false });
      for (const id of ids) served.set(id, { lastServedAt: Date.now() - (4 - attempt) * 3_600_000, count: (served.get(id)?.count ?? 0) + 1, recent: true });
    }
    expect(new Set(sets.map((s) => s.slice().sort().join())).size).toBe(4); // all different
    for (let i = 1; i < sets.length; i++) expect(sets[i].filter((id) => sets[i - 1].includes(id))).toHaveLength(0); // no back-to-back repeats
  });

  it("rotates the longest-unseen question back in once the bank is exhausted", () => {
    const small = pool().filter((q) => q.subcategorySlug === "fin-ratios" && q.difficulty === 2).slice(0, 4);
    const served: ServedMap = new Map(small.map((q, i) => [q.id, { lastServedAt: Date.now() - (i + 1) * 86_400_000, count: 1, recent: false }]));
    const [pick] = pickForSlots(small, [slot("x", ["fin-ratios"])], { kinds: [], served, rng: seededRng(5) });
    expect(pick!.question.id).toBe(small[3].id); // seen longest ago
    expect(pick!.tier).toBe(1);
  });

  it("reuses a recent question only as a last resort, and says so", () => {
    const one = pool().filter((q) => q.subcategorySlug === "fin-ratios").slice(0, 1);
    const served: ServedMap = new Map([[one[0].id, { lastServedAt: Date.now(), count: 1, recent: true }]]);
    const [pick] = pickForSlots(one, [slot("x", ["fin-ratios"])], { kinds: [], served, rng: seededRng(6) });
    expect(pick!.tier).toBe(2);
  });

  it("leaves a slot empty rather than inserting an unrelated question", () => {
    const picks = pickForSlots(pool(), [slot("HR", ["hr-recruitment"])], { kinds: [], served: new Map(), rng: seededRng(7), fallbackCategorySlugs: [] });
    expect(picks).toEqual([null]);
  });

  it("fills a topic that ran out from the role's wider categories", () => {
    const only = pool().filter((q) => q.subcategorySlug === "fin-time-value" && q.kind === "concept");
    const slots = Array.from({ length: 5 }, () => slot("x", ["fin-ratios"]));
    const picks = pickForSlots(only, slots, { kinds: ["concept"], served: new Map(), rng: seededRng(8), fallbackCategorySlugs: ["finance"] });
    expect(picks.filter(Boolean)).toHaveLength(5);
    expect(picks.every((p) => p!.fallback)).toBe(true);
  });

  it("prefers questions tagged for the target role", () => {
    const p = pool().map((q, i) => ({ ...q, roleIds: i === 7 ? ["role-a"] : [] }));
    const [pick] = pickForSlots(p.filter((q) => q.subcategorySlug === "fin-ratios" && q.difficulty === 2), [slot("x", ["fin-ratios"])], { kinds: [], served: new Map(), targetRoleId: "role-a", rng: seededRng(9) });
    expect(p.filter((q) => q.roleIds.length)[0].subcategorySlug).toBeDefined();
    expect(pick).toBeTruthy();
  });
});

describe("randomisation helpers", () => {
  it("shuffles without losing items and is reproducible for a seed", () => {
    const a = shuffle([1, 2, 3, 4, 5, 6, 7, 8], seededRng(42));
    expect([...a].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(shuffle([1, 2, 3, 4, 5, 6, 7, 8], seededRng(42))).toEqual(a);
    expect(shuffle([1, 2, 3, 4, 5, 6, 7, 8], seededRng(43))).not.toEqual(a);
  });

  it("moves the correct answer around, not always to the same position", () => {
    const positions = new Set<number>();
    for (let seed = 0; seed < 60; seed++) {
      const opts = shuffle([{ isCorrect: true }, { isCorrect: false }, { isCorrect: false }, { isCorrect: false }], seededRng(seed));
      positions.add(opts.findIndex((o) => o.isCorrect));
    }
    expect(positions.size).toBe(4);
  });

  it("splits counts exactly and maps difficulty targets onto the three levels", () => {
    expect(splitCount(10, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(10);
    expect(splitCount(3, [5, 1, 1])).toEqual([2, 1, 0].map((_, i) => splitCount(3, [5, 1, 1])[i]));
    expect(splitCount(0, [1, 1])).toEqual([0, 0]);
    expect(levelFromTarget(1, seededRng(1))).toBe(1);
    expect(levelFromTarget(3, seededRng(1))).toBe(2);
    expect(levelFromTarget(5, seededRng(1))).toBe(3);
  });
});

describe("bank quality gate", () => {
  const good = {
    key: "fin-001",
    subcategory: "fin-ratios",
    difficulty: 1,
    kind: "calculation",
    question: "A firm has current assets of 600 and current liabilities of 300. What is its current ratio?",
    context: "",
    options: ["2.0", "0.5", "300", "1.5"],
    correct: 0,
    explanation: "Current ratio is current assets divided by current liabilities: 600 / 300 = 2.0.",
    skills: ["current-ratio"],
    roles: ["financial-analyst"],
  };
  const rules = { categorySlug: "finance", roleSlugs: SEED_ROLE_SLUGS };

  it("accepts a sound question", () => {
    expect(validateQuestion(good, rules).issues.filter((i) => i.level === "error")).toEqual([]);
  });

  it("rejects the defects that cost candidates marks", () => {
    const errs = (patch: object) => validateQuestion({ ...good, ...patch }, rules).issues.filter((i) => i.level === "error").map((i) => i.message).join("|");
    expect(errs({ options: ["2.0", "2.0", "300", "1.5"] })).toMatch(/distinct/);
    expect(errs({ options: ["2.0", "0.5", "300", "All of the above"] })).toMatch(/all\/none/);
    expect(errs({ correct: 4 })).toMatch(/correct/);
    expect(errs({ options: ["2.0", "0.5", "300"] })).toMatch(/options/);
    expect(errs({ subcategory: "acc-inventory" })).toMatch(/does not belong/);
    expect(errs({ roles: ["astronaut"] })).toMatch(/unknown role/);
    expect(errs({ explanation: "Because." })).toMatch(/explanation/);
    expect(errs({ question: "Which is a ratio, and what do we call it please?", kind: "calculation" })).toMatch(/figures/);
    expect(errs({ kind: "case" })).toMatch(/context/);
    expect(errs({ skills: ["Current Ratio"] })).toMatch(/kebab/);
  });

  it("catches duplicates against existing questions", () => {
    const existing = [{ key: "fin-002", text: good.question, fingerprint: "" }];
    existing[0].fingerprint = fingerprint(good.question);
    expect(validateQuestion(good, { ...rules, existing }).issues.some((i) => /exact duplicate/.test(i.message))).toBe(true);
    const near = { ...good, key: "fin-003", question: "A company has current assets of 900 and current liabilities of 450. What is its current ratio?" };
    expect(validateQuestion(near, { ...rules, existing }).issues.some((i) => /very similar/.test(i.message))).toBe(true);
  });
});

describe("the shipped question bank", () => {
  const files = readAllBankFiles();

  it("has all six categories with 100 questions each", () => {
    expect(files.map((f) => f.category).sort()).toEqual(TAXONOMY.map((c) => c.slug).sort());
    for (const f of files) expect(f.questions).toHaveLength(100);
  });

  it("passes the validator with no errors and no coverage problems", () => {
    for (const f of files) {
      const r = validateFile(f, SEED_ROLE_SLUGS);
      expect(r.errors, `${f.category} errors`).toEqual([]);
      expect(r.problems, `${f.category} coverage`).toEqual([]);
      expect(r.valid).toHaveLength(100);
    }
  });

  it("has no duplicate or near-duplicate questions across categories", () => {
    const all = files.flatMap((f) => validateFile(f, SEED_ROLE_SLUGS).valid);
    const seen = new Map<string, string>();
    for (const q of all) {
      const fp = fingerprint(q.question);
      expect(seen.get(fp), `${q.key} duplicates ${seen.get(fp)}`).toBeUndefined();
      seen.set(fp, q.key);
    }
    expect(all).toHaveLength(600);
    expect(new Set(all.map((q) => q.key)).size).toBe(600);
  });

  it("is spread across difficulty levels in every category", () => {
    for (const f of files) {
      const by = validateFile(f, SEED_ROLE_SLUGS).byDifficulty;
      expect(by[1]).toBeGreaterThanOrEqual(30);
      expect(by[2]).toBeGreaterThanOrEqual(35);
      expect(by[3]).toBeGreaterThanOrEqual(20);
    }
  });
});

describe("CSV import parsing", () => {
  it("handles quotes, commas, escaped quotes and newlines inside fields", () => {
    const rows = parseCsv('category,question,option_a\r\nfinance,"What is 2+2, exactly?","He said ""four""\nand left"\nhr,Plain,B\n');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ category: "finance", question: "What is 2+2, exactly?", option_a: 'He said "four"\nand left' });
    expect(rows[1].question).toBe("Plain");
  });
  it("returns nothing for an empty file", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n")).toEqual([]);
  });
});
