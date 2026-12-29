import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AttemptRunner } from "@/components/assessments/attempt-runner";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getAttemptForTaking } from "@/lib/services/assessments";

export const metadata: Metadata = { title: "Assessment" };

export default async function AttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const user = await requireOnboardedUser();
  const data = await getAttemptForTaking(user.id, attemptId);
  if (!data) notFound();
  const { attempt, meta } = data;
  if (attempt.status === "graded" || attempt.status === "grading") redirect(`/assessments/${attempt.id}/results`);

  return (
    <AttemptRunner
      // A new status from the server (after router.refresh) restarts the state machine in the right phase.
      key={attempt.status}
      attemptId={attempt.id}
      status={attempt.status}
      error={attempt.error}
      kind={attempt.kind}
      meta={{ title: meta.title, targetTitle: meta.targetTitle, position: meta.position, objectives: meta.objectives }}
      info={{
        questionCount: "questionCount" in data ? (data.questionCount ?? 0) : 0,
        totalMarks: "totalMarks" in data ? (data.totalMarks ?? 0) : 0,
        estimatedMinutes: "estimatedMinutes" in data ? (data.estimatedMinutes ?? 0) : 0,
        timeLimitMinutes: attempt.timeLimitMinutes,
        passingScore: attempt.passingScore,
        minEssentialScore: attempt.minEssentialScore,
        attemptNo: attempt.attemptNo,
      }}
      questions={data.questions}
      answers={data.answers}
      flagged={attempt.flaggedForReview}
      deadlineAt={attempt.deadlineAt?.toISOString() ?? null}
      serverNow={new Date().toISOString()}
    />
  );
}
