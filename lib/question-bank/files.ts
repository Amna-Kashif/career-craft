import fs from "node:fs";
import path from "node:path";
import { SEED_INDUSTRIES } from "@/lib/db/seed-data";
import { slugify } from "@/lib/utils";
import { TAXONOMY } from "./taxonomy";

/** Where the vetted seed questions live. One JSON file per category. */
export const BANK_DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "lib/question-bank/data");

export const SEED_ROLE_SLUGS = SEED_INDUSTRIES.flatMap((i) => i.roles.map((r) => slugify(r.title)));

export type RawBankFile = { category: string; questions: unknown[] };

export function readBankFile(categorySlug: string): RawBankFile | null {
  const file = path.join(BANK_DATA_DIR, `${categorySlug}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as RawBankFile;
}

export function readAllBankFiles(): RawBankFile[] {
  return TAXONOMY.map((c) => readBankFile(c.slug)).filter((f): f is RawBankFile => f !== null);
}
