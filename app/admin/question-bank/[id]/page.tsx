import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { BankQuestionForm } from "@/components/admin/bank-question-form";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { jobRoles } from "@/lib/db/schema";
import { loadTaxonomy } from "@/lib/services/question-bank";
import { getBankQuestion } from "@/lib/services/question-bank-admin";

export const metadata: Metadata = { title: "Edit question" };

export default async function EditBankQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (id.length > 80) notFound();
  const [q, taxonomy, activeRoles] = await Promise.all([
    getBankQuestion(id),
    loadTaxonomy({ includeInactive: true }),
    db.select({ slug: jobRoles.slug, title: jobRoles.title }).from(jobRoles).where(eq(jobRoles.isActive, true)).orderBy(asc(jobRoles.title)),
  ]);
  if (!q) notFound();

  // Keep roles that are tagged on the question but no longer active, so saving does not silently drop them.
  const known = new Set(activeRoles.map((r) => r.slug));
  const roles = [...activeRoles, ...q.roles.filter((r) => !known.has(r.slug)).map((r) => ({ slug: r.slug, title: `${r.title} (inactive)` }))];
  const correct = Math.max(0, q.options.findIndex((o) => o.isCorrect));
  // Values equal to the level default are shown blank, so changing the level keeps following the default.
  const level = (q.difficulty >= 3 ? 3 : q.difficulty <= 1 ? 1 : 2) as 1 | 2 | 3;
  const marksDefault = { 1: 1, 2: 1, 3: 2 }[level];
  const secondsDefault = { 1: 45, 2: 75, 3: 110 }[level];

  return (
    <>
      <Link href="/admin/question-bank" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden /> Question bank
      </Link>
      <PageHeader eyebrow={`${q.categoryName} · ${q.subcategoryName}`} title="Edit question" description={q.externalKey ? `Key ${q.externalKey}` : undefined} />
      <BankQuestionForm
        key={`${q.id}-${q.updatedAt.getTime()}-${q.isActive}`}
        taxonomy={taxonomy.categories.map((c) => ({ slug: c.slug, name: c.name, subcategories: c.subcategories.map((s) => ({ slug: s.slug, name: s.name, isActive: s.isActive })) }))}
        roles={roles}
        usage={{ key: q.externalKey, source: q.source, editedByAdmin: q.editedByAdmin, timesServed: q.timesServed, timesCorrect: q.timesCorrect, userReports: q.userReports }}
        initial={{
          id: q.id,
          categorySlug: q.categorySlug,
          subcategorySlug: q.subcategorySlug,
          text: q.text,
          context: q.context,
          kind: q.kind,
          difficulty: q.difficulty,
          options: [0, 1, 2, 3].map((i) => q.options[i]?.text ?? ""),
          correct,
          explanation: q.explanation,
          skills: q.skills,
          roleSlugs: q.roles.map((r) => r.slug),
          marks: q.marks === marksDefault ? null : q.marks,
          seconds: q.estimatedSeconds === secondsDefault ? null : q.estimatedSeconds,
          isActive: q.isActive,
        }}
      />
    </>
  );
}
