import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { Scale } from "lucide-react";
import { DisputeList } from "@/components/admin/dispute-list";
import { Alert, EmptyState, PageHeader } from "@/components/ui/card";
import { QUESTION_TYPE_LABEL } from "@/lib/ai/schemas";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { generatedQuestions, userAnswers } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Disputes" };

export default async function AdminDisputesPage() {
  await requireAdmin();
  // The list deliberately omits the answer text and the user's reason: those load only when a dispute is opened.
  const rows = await db
    .select({
      answerId: userAnswers.id,
      awardedMarks: userAnswers.awardedMarks,
      disputedAt: userAnswers.disputedAt,
      questionText: generatedQuestions.text,
      competency: generatedQuestions.competency,
      type: generatedQuestions.type,
      maxMarks: generatedQuestions.maxMarks,
    })
    .from(userAnswers)
    .innerJoin(generatedQuestions, eq(generatedQuestions.id, userAnswers.questionId))
    .where(eq(userAnswers.disputeStatus, "open"))
    .orderBy(asc(userAnswers.disputedAt))
    .limit(100);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Disputes" description="Users can ask for a human review of an AI-evaluated written answer. Compare the answer with the rubric, then uphold the marks or adjust them." />
      <Alert className="mb-6" title="Least-privilege access">
        Opening a dispute reveals that one answer so it can be reviewed, and each open is written to the audit log as dispute.view. The user&apos;s name, CV and other answers are not shown.
      </Alert>
      {rows.length === 0 ? (
        <EmptyState icon={Scale} title="No open disputes" description="Review requests appear here, oldest first, as soon as a user submits one from their results page." />
      ) : (
        <DisputeList
          rows={rows.map((r) => ({
            answerId: r.answerId,
            questionText: r.questionText,
            competency: r.competency,
            typeLabel: QUESTION_TYPE_LABEL[r.type] ?? r.type,
            maxMarks: r.maxMarks,
            awardedMarks: r.awardedMarks,
            disputedAt: r.disputedAt?.toISOString() ?? null,
          }))}
        />
      )}
    </>
  );
}
