import { randomInt } from "node:crypto";
import type { BankKind } from "@/lib/db/schema";

/**
 * Question selection and randomisation. Pure given an `rng`, so every rule is unit-testable.
 * Production uses a cryptographically secure RNG; the selection never depends on client input.
 */

export type Rng = () => number;

/** Secure server-side randomness in [0, 1). */
export const secureRng: Rng = () => randomInt(0, 2 ** 30) / 2 ** 30;

/** Deterministic generator for tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type Level = 1 | 2 | 3;

export type PoolQuestion = {
  id: string;
  categorySlug: string;
  subcategorySlug: string;
  difficulty: Level;
  kind: BankKind;
  roleIds: string[];
};

/** What the user has already seen. `recent` questions are only reused when nothing fresher fits. */
export type ServedMap = Map<string, { lastServedAt: number; count: number; recent: boolean }>;

export type Slot = {
  /** Label stored as the question's competency (a role requirement, or a topic name in practice). */
  competency: string;
  essential: boolean;
  subcategorySlugs: string[];
  level: Level;
};

export type PickOptions = {
  kinds: BankKind[];
  served: ServedMap;
  targetRoleId?: string | null;
  rng: Rng;
  /** Categories in which fallback fills are allowed when a slot's own topics are exhausted. */
  fallbackCategorySlugs?: string[];
};

export type Pick = { slotIndex: number; question: PoolQuestion; tier: 0 | 1 | 2; fallback: boolean; competency: string; essential: boolean };

/** Maps the blueprint's 1-5 difficulty target onto the bank's three levels. */
export function levelFromTarget(difficulty: number, rng: Rng): Level {
  if (difficulty <= 1.5) return 1;
  if (difficulty < 2.5) return rng() < 0.5 ? 1 : 2;
  if (difficulty < 3.5) return 2;
  if (difficulty < 4.5) return rng() < 0.5 ? 2 : 3;
  return 3;
}

function score(q: PoolQuestion, slot: Slot, o: PickOptions): { s: number; tier: 0 | 1 | 2 } {
  const seen = o.served.get(q.id);
  const tier: 0 | 1 | 2 = !seen ? 0 : seen.recent ? 2 : 1;
  let s = tier * 1000;
  // Among previously-seen questions, rotate the longest-unseen first.
  if (seen && tier === 1) s += Math.max(0, 400 - (Date.now() - seen.lastServedAt) / 3_600_000); // fades to zero after ~16 days
  if (seen) s += seen.count * 4;
  s += Math.abs(q.difficulty - slot.level) * 100;
  if (o.targetRoleId && q.roleIds.includes(o.targetRoleId)) s -= 30;
  s += o.rng() * 20;
  return { s, tier };
}

/**
 * Fills each slot with the best available unseen question for its topics and level.
 * Passes, from strictest to loosest: (1) own topics + stage kinds, (2) role categories + stage
 * kinds, (3) own topics, any kind. A slot that still cannot be filled returns no pick, so callers can
 * report honest coverage instead of inserting an unrelated question.
 */
export function pickForSlots(pool: readonly PoolQuestion[], slots: readonly Slot[], o: PickOptions): (Pick | null)[] {
  const taken = new Set<string>();
  const result: (Pick | null)[] = slots.map(() => null);
  const kindOk = (q: PoolQuestion) => o.kinds.length === 0 || o.kinds.includes(q.kind);

  // Freshness outranks topic purity: every pass first looks only for questions this user has never seen,
  // then for ones seen long ago, and only then for recently seen ones.
  const best = (slot: Slot, filter: (q: PoolQuestion) => boolean, maxTier: 0 | 1 | 2) => {
    let top: { q: PoolQuestion; s: number; tier: 0 | 1 | 2 } | null = null;
    for (const q of pool) {
      if (taken.has(q.id) || !filter(q)) continue;
      const { s, tier } = score(q, slot, o);
      if (tier > maxTier) continue;
      if (!top || s < top.s) top = { q, s, tier };
    }
    return top;
  };

  const passes: { fallback: boolean; filter: (slot: Slot) => (q: PoolQuestion) => boolean }[] = [
    { fallback: false, filter: (slot) => (q) => slot.subcategorySlugs.includes(q.subcategorySlug) && kindOk(q) },
    { fallback: true, filter: (slot) => (q) => (o.fallbackCategorySlugs ?? []).includes(q.categorySlug) && slot.subcategorySlugs.length > 0 && kindOk(q) },
    { fallback: true, filter: (slot) => (q) => slot.subcategorySlugs.includes(q.subcategorySlug) },
  ];

  for (const maxTier of [0, 1, 2] as const) {
    for (const pass of passes) {
      // Scarcest slots first, so a rare topic is not starved by flexible slots filled earlier.
      const order = slots
        .map((s, i) => ({ s, i, n: pool.filter((q) => !taken.has(q.id) && pass.filter(s)(q) && score(q, s, o).tier <= maxTier).length }))
        .filter((x) => result[x.i] === null)
        .sort((x, y) => x.n - y.n || x.i - y.i);
      for (const { s, i } of order) {
        const top = best(s, pass.filter(s), maxTier);
        if (!top) continue;
        taken.add(top.q.id);
        result[i] = { slotIndex: i, question: top.q, tier: top.tier, fallback: pass.fallback, competency: s.competency, essential: s.essential };
      }
    }
  }
  return result;
}

/** Shuffles answer options and returns where the correct one landed, so the key is never "always A". */
export function shuffleOptions<T extends { isCorrect: boolean }>(options: readonly T[], rng: Rng): T[] {
  return shuffle(options, rng);
}

/** Largest-remainder split of `count` over weights; every weight above zero gets at least one slot when possible. */
export function splitCount(count: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (count <= 0 || total <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (w / total) * count);
  const out = exact.map((e) => Math.floor(e));
  let left = count - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}
