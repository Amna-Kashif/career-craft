import { readBankFile, SEED_ROLE_SLUGS } from "../lib/question-bank/files";
import { validateFile } from "../lib/question-bank/validate";
import { TAXONOMY } from "../lib/question-bank/taxonomy";
import { fingerprint } from "../lib/ai/duplicate-detection";

/**
 * Usage: npm run bank:validate [category-slug ...]
 * Validates seed files in lib/question-bank/data and exits non-zero on any error or coverage problem.
 */
const wanted = process.argv.slice(2);
const slugs = wanted.length ? wanted : TAXONOMY.map((c) => c.slug);
let failed = false;
const across: { key: string; text: string; fingerprint: string }[] = [];

for (const slug of slugs) {
  const file = readBankFile(slug);
  if (!file) {
    console.log(`\n[${slug}] no file yet`);
    failed = true;
    continue;
  }
  const r = validateFile(file, SEED_ROLE_SLUGS, across);
  for (const q of r.valid) across.push({ key: q.key, text: q.question, fingerprint: fingerprint(q.question) });
  console.log(`\n[${slug}] ${r.valid.length} valid of ${r.total}  | beginner ${r.byDifficulty[1]}, intermediate ${r.byDifficulty[2]}, advanced ${r.byDifficulty[3]}`);
  console.log(`  kinds: ${Object.entries(r.byKind).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  console.log(`  correct option A/B/C/D: ${r.correctIndex.join("/")}`);
  console.log(`  subcategories: ${Object.entries(r.bySubcategory).map(([k, v]) => `${k.split("-").slice(1).join("-")}:${v}`).join(" ")}`);
  for (const e of r.errors) console.log(`  ERROR   ${e.key}: ${e.message}`);
  for (const p of r.problems) console.log(`  COVERAGE ${p}`);
  for (const w of r.warnings.slice(0, 40)) console.log(`  warning ${w.key}: ${w.message}`);
  if (r.warnings.length > 40) console.log(`  … ${r.warnings.length - 40} more warnings`);
  if (r.errors.length || r.problems.length) failed = true;
}
console.log(failed ? "\nValidation FAILED" : "\nValidation passed");
process.exit(failed ? 1 : 0);
