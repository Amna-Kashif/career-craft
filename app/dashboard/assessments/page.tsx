import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { PathwayTimeline, type PathwayStage } from "@/components/assessments/pathway-timeline";
import { ATTEMPT_STATUS_LABEL, num } from "@/components/assessments/shared";
import { NoTargetState } from "@/components/no-target";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, Progress } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getPathwayView, listAttempts } from "@/lib/services/assessments";
import { getActiveTarget } from "@/lib/services/targets";
import { formatDate, formatDateTime, formatDuration } from "@/lib/utils";

export const metadata: Metadata = { title: "Assessments" };

export default async function AssessmentsPage() {
  const user = await requireOnboardedUser();
  const target = await getActiveTarget(user.id);
  if (!target) {
    return (
      <>
        <PageHeader eyebrow="Readiness pathway" title="Assessments" description="A six-stage pathway that measures how ready you are for one specific role." />
        <NoTargetState purpose="Your assessment pathway is built around the requirements of a specific role." />
      </>
    );
  }

  const [pathway, attempts] = await Promise.all([getPathwayView(user.id, target.id), listAttempts(user.id, { targetId: target.id, kind: "stage", limit: 50 })]);
  const stages: PathwayStage[] = pathway.map((s) => ({
    assessmentId: s.assessmentId,
    key: s.key,
    position: s.position,
    title: s.title,
    description: s.description,
    objectives: s.objectives,
    passingScore: s.passingScore,
    minEssentialScore: s.minEssentialScore,
    questionCount: s.questionCount,
    timeLimitMinutes: s.timeLimitMinutes,
    status: s.status,
    bestScore: s.bestScore,
    lastScore: s.lastScore,
    attemptsCount: s.attemptsCount,
    passedAtLabel: s.passedAt ? formatDate(s.passedAt) : null,
    lockedReason: s.lockedReason,
    openAttempt: s.openAttempt ? { id: s.openAttempt.id, status: s.openAttempt.status, error: s.openAttempt.error } : null,
  }));
  const passed = stages.filter((s) => s.status === "passed").length;
  const current = stages.find((s) => s.status === "available") ?? null;

  return (
    <>
      <PageHeader
        eyebrow="Readiness pathway"
        title="Assessments"
        description={`Six stages that build the evidence behind your readiness score for ${target.title}. Each stage unlocks when you pass the one before it.`}
      />

      <Card className="mb-8">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <p className="eyebrow">Pathway progress</p>
            <p className="mt-1.5 font-serif text-2xl font-medium tracking-tight">
              <span className="tnum">{passed}</span> of <span className="tnum">{stages.length}</span> stages complete
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {current ? `Current stage: ${String(current.position).padStart(2, "0")} ${current.title}.` : stages.length ? "Every stage is complete. Your final readiness report is available." : "Your pathway is being prepared."}
            </p>
          </div>
          <div className="w-full sm:w-64">
            <Progress value={stages.length ? (passed / stages.length) * 100 : 0} label="Stages completed" tone="success" className="h-2" />
          </div>
        </CardContent>
      </Card>

      <Alert tone="info" title="How attempts work" className="mb-8">
        Stage questions come from the question bank, not from AI, and differ on every attempt: the selection avoids questions you have seen recently and is matched to your role. Retakes are not made easier, and it is your best completed attempt that counts towards readiness.
      </Alert>

      {stages.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No stages configured" description="This pathway has no stages yet. An administrator needs to configure the assessment stages before you can begin." />
      ) : (
        <section aria-labelledby="pathway-heading">
          <h2 id="pathway-heading" className="sr-only">
            Pathway stages
          </h2>
          <PathwayTimeline stages={stages} />
        </section>
      )}

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Attempt history</CardTitle>
          <CardDescription>Every stage attempt for {target.title}, most recent first.</CardDescription>
        </CardHeader>
        <CardContent>
          {attempts.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">You have not started a stage assessment yet. Your attempts and results will be listed here.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <caption className="sr-only">Stage assessment attempts</caption>
                <thead>
                  <tr className="border-b border-border">
                    {["Stage", "Attempt", "Date", "Score", "Outcome", "Time taken", ""].map((h, i) => (
                      <th key={i} scope="col" className="eyebrow py-2.5 pr-4 font-bold">
                        {h || <span className="sr-only">Actions</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((a) => {
                    const graded = a.status === "graded" && a.score !== null;
                    return (
                      <tr key={a.id} className="border-b border-border last:border-0">
                        <th scope="row" className="py-3 pr-4 font-semibold">
                          {a.stageTitle ?? "Stage assessment"}
                        </th>
                        <td className="tnum py-3 pr-4 text-muted-foreground">#{a.attemptNo}</td>
                        <td className="tnum py-3 pr-4 whitespace-nowrap text-muted-foreground">{formatDateTime(a.createdAt)}</td>
                        <td className="tnum py-3 pr-4 font-semibold">{graded ? `${num(a.score as number)}%` : "—"}</td>
                        <td className="py-3 pr-4">
                          {graded ? <Badge tone={a.passed ? "success" : "warning"}>{a.passed ? "Passed" : "Not passed"}</Badge> : <Badge tone={a.status === "generation_failed" ? "danger" : "neutral"}>{ATTEMPT_STATUS_LABEL[a.status] ?? a.status}</Badge>}
                        </td>
                        <td className="tnum py-3 pr-4 text-muted-foreground">{graded && a.durationSeconds !== null ? formatDuration(a.durationSeconds) : "—"}</td>
                        <td className="py-3 text-right">
                          <Link href={graded || a.status === "grading" ? `/assessments/${a.id}/results` : `/assessments/${a.id}`} className="font-semibold text-primary underline underline-offset-4 hover:no-underline">
                            {graded ? "View results" : a.status === "grading" ? "View progress" : a.status === "generation_failed" ? "Retry" : "Continue"}
                            <span className="sr-only">
                              {" "}
                              for {a.stageTitle ?? "stage"} attempt {a.attemptNo}
                            </span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
