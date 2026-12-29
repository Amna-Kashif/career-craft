import type { Metadata } from "next";
import Link from "next/link";
import { History, Target } from "lucide-react";
import { SessionHistory } from "@/components/interview/session-history";
import { FEEDBACK_SCOPE_NOTE } from "@/components/interview/feedback-panel";
import { StartGrid } from "@/components/interview/start-grid";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listInterviewSessions } from "@/lib/services/interview";
import { getActiveTarget } from "@/lib/services/targets";

export const metadata: Metadata = { title: "Interview Studio" };

export default async function InterviewStudioPage() {
  const user = await requireOnboardedUser();
  const [target, sessions] = await Promise.all([getActiveTarget(user.id), listInterviewSessions(user.id)]);

  return (
    <>
      <PageHeader
        eyebrow="Practice"
        title="Interview Studio"
        description={
          target
            ? `Practise interview answers for ${target.title}. Every session writes new questions from your target role and confirmed profile, then gives structured feedback on each answer.`
            : "Practise interview answers and get structured feedback on each one."
        }
      />

      {target ? (
        <section aria-labelledby="start-heading">
          <h2 id="start-heading" className="eyebrow mb-3">
            Choose an interview type
          </h2>
          <StartGrid targetTitle={target.title} />
          <Alert className="mt-5">{FEEDBACK_SCOPE_NOTE}</Alert>
        </section>
      ) : (
        <EmptyState
          icon={Target}
          title="Choose a target role first"
          description="Interview questions are written for a specific role. Select a target role and the studio will tailor every session to it."
          action={
            <Button asChild>
              <Link href="/dashboard/targets">Choose a target role</Link>
            </Button>
          }
        />
      )}

      <section aria-labelledby="history-heading" className="mt-10">
        <h2 id="history-heading" className="eyebrow mb-3">
          Session history
        </h2>
        {sessions.length ? (
          <SessionHistory rows={sessions.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() }))} />
        ) : (
          <EmptyState icon={History} title="No interview sessions yet" description="Sessions you start appear here with your progress and overall score, so you can continue or review them later." />
        )}
      </section>
    </>
  );
}
