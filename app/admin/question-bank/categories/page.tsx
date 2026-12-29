import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { BankCategoryManager } from "@/components/admin/bank-category-manager";
import { Alert, PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { bankQuestions } from "@/lib/db/schema";
import { loadTaxonomy } from "@/lib/services/question-bank";

export const metadata: Metadata = { title: "Categories and topics" };

export default async function BankCategoriesPage() {
  await requireAdmin();
  const [taxonomy, counts] = await Promise.all([
    loadTaxonomy({ includeInactive: true }),
    db.select({ categoryId: bankQuestions.categoryId, subcategoryId: bankQuestions.subcategoryId, n: sql<number>`count(*)::int` }).from(bankQuestions).groupBy(bankQuestions.categoryId, bankQuestions.subcategoryId),
  ]);
  const bySub = new Map(counts.map((c) => [c.subcategoryId, c.n]));
  const byCat = new Map<string, number>();
  for (const c of counts) byCat.set(c.categoryId, (byCat.get(c.categoryId) ?? 0) + c.n);

  return (
    <>
      <Link href="/admin/question-bank" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden /> Question bank
      </Link>
      <PageHeader eyebrow="Question bank" title="Categories and topics" description="The subjects questions are filed under. Add a category or topic here and it is available in the question form straight away." />
      <Alert tone="info" title="How keywords work" className="mb-6">
        Keywords are comma-separated, lower-case phrases. When a learner picks a role or uploads a CV, each role requirement and CV skill is matched against these phrases to decide which categories and topics to assess. For example, a topic with the keywords <em>vlookup, xlookup, index match</em> is chosen for a role that requires &ldquo;XLOOKUP&rdquo;. Seeded topics&apos; keywords are reset to the platform defaults only when the platform&apos;s taxonomy version changes, so your edits otherwise stay.
      </Alert>
      <BankCategoryManager
        categories={taxonomy.categories.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          description: c.description,
          keywords: c.keywords,
          isActive: c.isActive,
          questions: byCat.get(c.id) ?? 0,
          subcategories: c.subcategories.map((s) => ({ id: s.id, slug: s.slug, name: s.name, keywords: s.keywords, isActive: s.isActive, questions: bySub.get(s.id) ?? 0 })),
        }))}
      />
    </>
  );
}
