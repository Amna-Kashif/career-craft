import { normalizeText } from "@/lib/ai/sanitize";

/**
 * Maps free text (a role requirement such as "Financial ratios", or a skill from a CV) onto
 * question-bank topics. Pure: the taxonomy is passed in, normally loaded from the database so
 * that administrators' additions and keyword edits take effect without code changes.
 */

export type TopicTaxonomy = {
  categories: {
    id: string;
    slug: string;
    name: string;
    keywords: string[];
    subcategories: { id: string; slug: string; name: string; keywords: string[] }[];
  }[];
};

export type TopicMatch = { categorySlug: string; subcategorySlugs: string[]; score: number };

const cache = new WeakMap<object, Map<string, RegExp>>();

function keywordRegex(taxonomy: object, keyword: string): RegExp | null {
  let m = cache.get(taxonomy);
  if (!m) cache.set(taxonomy, (m = new Map()));
  const hit = m.get(keyword);
  if (hit) return hit;
  const k = normalizeText(keyword);
  if (!k) return null;
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Short acronyms (seo, crm, npv) must match whole words; longer phrases match word starts so plurals work.
  const re = new RegExp(k.length <= 4 ? `(^| )${esc}( |$)` : `(^| )${esc}`);
  m.set(keyword, re);
  return re;
}

function hits(taxonomy: object, text: string, keywords: string[]): number {
  let score = 0;
  for (const kw of keywords) {
    const re = keywordRegex(taxonomy, kw);
    if (re?.test(text)) score += Math.max(1, normalizeText(kw).split(" ").length);
  }
  return score;
}

/**
 * Specific (subcategory) matches win over broad (category) matches: "Financial reporting" selects
 * the financial-statements topic rather than the whole of Finance.
 */
export function matchTopics(text: string, taxonomy: TopicTaxonomy): TopicMatch[] {
  const norm = normalizeText(text);
  if (!norm) return [];
  const specific: TopicMatch[] = [];
  const broad: TopicMatch[] = [];
  for (const cat of taxonomy.categories) {
    const subHits = cat.subcategories.map((s) => ({ slug: s.slug, score: hits(taxonomy, norm, s.keywords) })).filter((s) => s.score > 0);
    if (subHits.length) {
      specific.push({ categorySlug: cat.slug, subcategorySlugs: subHits.map((s) => s.slug), score: subHits.reduce((a, s) => a + s.score * 2, 0) });
      continue;
    }
    const catScore = hits(taxonomy, norm, cat.keywords);
    if (catScore > 0) broad.push({ categorySlug: cat.slug, subcategorySlugs: cat.subcategories.map((s) => s.slug), score: catScore });
  }
  return (specific.length ? specific : broad).sort((a, b) => b.score - a.score);
}

export type RequirementTopics = { name: string; essential: boolean; categorySlugs: string[]; subcategorySlugs: string[] };

export function topicsForRequirements(reqs: { name: string; essential: boolean }[], taxonomy: TopicTaxonomy): { mapped: RequirementTopics[]; unmapped: string[] } {
  const mapped: RequirementTopics[] = [];
  const unmapped: string[] = [];
  for (const r of reqs) {
    const m = matchTopics(r.name, taxonomy);
    if (!m.length) unmapped.push(r.name);
    else mapped.push({ name: r.name, essential: r.essential, categorySlugs: m.map((x) => x.categorySlug), subcategorySlugs: [...new Set(m.flatMap((x) => x.subcategorySlugs))] });
  }
  return { mapped, unmapped };
}

/** Categories and topics a person claims on their CV (skills, tools, certifications, job titles). */
export function topicsClaimedByCv(items: string[], taxonomy: TopicTaxonomy): Set<string> {
  const out = new Set<string>();
  for (const item of items) for (const m of matchTopics(item, taxonomy)) for (const s of m.subcategorySlugs) out.add(s);
  return out;
}
