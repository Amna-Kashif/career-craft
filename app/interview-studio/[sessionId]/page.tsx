import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { INTERVIEW_TYPE_LABEL, type InterviewType } from "@/lib/ai/schemas";
import { SessionRunner } from "@/components/interview/session-runner";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getInterviewSession } from "@/lib/services/interview";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Interview session" };

export default async function InterviewSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requireOnboardedUser();
  const { sessionId } = await params;
  const session = await getInterviewSession(user.id, sessionId);
  if (!session || session.questions.length === 0) notFound();

  return (
    <>
      <PageHeader
        eyebrow={`Interview Studio · ${formatDate(session.createdAt)}`}
        title={INTERVIEW_TYPE_LABEL[session.type as InterviewType] ?? "Interview"}
        description={`Target role: ${session.targetTitle}. Answer one question at a time; feedback appears after each answer.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/interview-studio">
              <ArrowLeft aria-hidden /> All sessions
            </Link>
          </Button>
        }
      />
      <SessionRunner
        sessionId={session.id}
        questions={session.questions}
        initialResponses={session.responses.map((r) => ({ questionIndex: r.questionIndex, answerText: r.answerText, inputMode: r.inputMode, feedback: r.feedback, score: r.score }))}
      />
    </>
  );
}
