import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { BankQuestionForm } from "@/components/admin/bank-question-form";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { jobRoles } from "@/lib/db/schema";
import { loadTaxonomy } from "@/lib/services/question-bank";

export const metadata: Metadata = { title: "New question" };

export default async function NewBankQuestionPage() {
  await requireAdmin();
  const [taxonomy, roles] = await Promise.all([loadTaxonomy({ includeInactive: true }), db.select({ slug: jobRoles.slug, title: jobRoles.title }).from(jobRoles).where(eq(jobRoles.isActive, true)).orderBy(asc(jobRoles.title))]);
  return (
    <>
      <Link href="/admin/question-bank" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden /> Question bank
      </Link>
      <PageHeader eyebrow="Question bank" title="New question" description="Write one original, unambiguous multiple-choice question. It is checked against the authoring rules when you save." />
      <BankQuestionForm
        taxonomy={taxonomy.categories.map((c) => ({ slug: c.slug, name: c.name, subcategories: c.subcategories.map((s) => ({ slug: s.slug, name: s.name, isActive: s.isActive })) }))}
        roles={roles}
        initial={{ categorySlug: "", subcategorySlug: "", text: "", context: "", kind: "concept", difficulty: 1, options: ["", "", "", ""], correct: 0, explanation: "", skills: [], roleSlugs: [], marks: null, seconds: null, isActive: true }}
      />
    </>
  );
}
