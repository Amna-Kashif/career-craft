import { createHash } from "node:crypto";
import { normalizeText } from "./sanitize";

/**
 * Duplicate detection for generated questions. Pure and deterministic.
 * 1. Exact: SHA-256 fingerprint of the normalised question text.
 * 2. Near-duplicate: cosine similarity over stemmed content words with numbers masked,
 *    so "same question, different figures" is caught as a repeat.
 * An optional embedding pass (lib/ai/embeddings.ts) adds true semantic comparison when configured.
 */

const STOP = new Set(
  "a an the of to in on for and or is are was were be been being with by at from as that this these those it its into than then which what who whom whose when where why how do does did can could should would will shall may might must not no yes if but so such per each any all both either neither your you their they them we our i he she his her following select choose statement true false correct best most least company answer question given calculate determine identify explain describe".split(
    " ",
  ),
);

function stem(w: string): string {
  if (w.length <= 4) return w;
  return w
    .replace(/(ization|isation)$/, "ize")
    .replace(/(ations|ation)$/, "ate")
    .replace(/(ments|ment)$/, "")
    .replace(/(ingly|edly)$/, "")
    .replace(/(ies)$/, "y")
    .replace(/(ing|ed|es|s)$/, "");
}

export function contentTokens(text: string): string[] {
  return normalizeText(text)
    .replace(/\d[\d.,%]*/g, " # ")
    .split(" ")
    .filter((w) => w && (w === "#" || (w.length > 2 && !STOP.has(w))))
    .map(stem);
}

export function fingerprint(text: string): string {
  // Sentence punctuation is dropped (decimal points are kept) so trivial edits do not defeat the exact match.
  const canonical = normalizeText(text)
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(canonical).digest("hex");
}

function vector(tokens: string[]): Map<string, number> {
  const v = new Map<string, number>();
  for (const t of tokens) {
    if (t === "#") continue; // masked numbers carry no topical meaning
    v.set(t, (v.get(t) ?? 0) + 1);
  }
  // Bigrams add word-order sensitivity so shared vocabulary alone is not enough.
  const words = tokens.filter((t) => t !== "#");
  for (let i = 0; i < words.length - 1; i++) {
    const bg = `${words[i]}_${words[i + 1]}`;
    v.set(bg, (v.get(bg) ?? 0) + 1);
  }
  return v;
}

export type PreparedText = Map<string, number>;
export const prepareText = (text: string): PreparedText => vector(contentTokens(text));

export function similarity(a: string, b: string): number {
  return similarityPrepared(prepareText(a), prepareText(b));
}

/** Same score as similarity(), for callers comparing many pairs (text is tokenised once). */
export function similarityPrepared(va: PreparedText, vb: PreparedText): number {
  if (va.size === 0 || vb.size === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, x] of va) {
    na += x * x;
    const y = vb.get(k);
    if (y) dot += x * y;
  }
  for (const y of vb.values()) nb += y * y;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export type DuplicateVerdict = { duplicate: boolean; reason: "exact" | "similar" | null; score: number; matchedIndex: number };

/** Compares a candidate question against prior question texts (history and the current batch). */
export function checkDuplicate(candidate: string, priorTexts: string[], priorFingerprints: Set<string>, threshold: number): DuplicateVerdict {
  if (priorFingerprints.has(fingerprint(candidate))) return { duplicate: true, reason: "exact", score: 1, matchedIndex: -1 };
  let best = 0;
  let idx = -1;
  for (let i = 0; i < priorTexts.length; i++) {
    const s = similarity(candidate, priorTexts[i]);
    if (s > best) {
      best = s;
      idx = i;
    }
  }
  return best >= threshold ? { duplicate: true, reason: "similar", score: best, matchedIndex: idx } : { duplicate: false, reason: null, score: best, matchedIndex: idx };
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
