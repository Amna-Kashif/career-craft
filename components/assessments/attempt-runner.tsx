"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Alert, Badge, Card, CardContent, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { beginAttemptAction, retryGenerationAction } from "@/lib/actions/assessments";
import type { AnswerValue, AttemptStatus } from "@/lib/db/schema";
import { AttemptTest, type TakingQuestion } from "./attempt-test";
import { fetchAttemptStatus, type AttemptStatusData } from "./attempt-status";

type Meta = { title: string; targetTitle: string; position: number | null; objectives: string[] };
type Info = { questionCount: number; totalMarks: number; estimatedMinutes: number; timeLimitMinutes: number | null; passingScore: number; minEssentialScore: number; attemptNo: number };

export type AttemptRunnerProps = {
  attemptId: string;
  status: AttemptStatus;
  error: string | null;
  kind: "stage" | "practice";
  meta: Meta;
  info: Info;
  questions: TakingQuestion[];
  answers: Record<string, AnswerValue>;
  flagged: string[];
  deadlineAt: string | null;
  serverNow: string;
};

/** State machine for one attempt. The server decides the phase; this component only renders it and polls for changes. */
export function AttemptRunner(props: AttemptRunnerProps) {
  const { status } = props;
  if (status === "generating" || status === "generation_failed") return <GeneratingPhase {...props} />;
  if (status === "ready") return <ReadyPhase {...props} />;
  if (status === "in_progress") {
    return (
      <AttemptTest
        attemptId={props.attemptId}
        title={props.meta.title}
        targetTitle={props.meta.targetTitle}
        kind={props.kind}
        questions={props.questions}
        initialAnswers={props.answers}
        initialFlagged={props.flagged}
        deadlineAt={props.deadlineAt}
        serverNow={props.serverNow}
      />
    );
  }
  // graded / grading are redirected by the server page; this is only reachable in a brief transition.
  return (
    <Shell eyebrow="Assessment" title={props.meta.title}>
      <Alert tone="info" title="This attempt has been submitted">
        <Link href={`/assessments/${props.attemptId}/results`}>Open the results</Link>
      </Alert>
    </Shell>
  );
}

function Shell({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl">
      <p className="eyebrow mb-2">{eyebrow}</p>
      <h1 className="display text-3xl sm:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 text-sm text-muted-foreground sm:text-[15px]">{subtitle}</p>}
      <div className="mt-8 space-y-6">{children}</div>
    </div>
  );
}

function GeneratingPhase({ attemptId, status, error, meta, kind }: AttemptRunnerProps) {
  const router = useRouter();
  const [failed, setFailed] = useState<string | null>(status === "generation_failed" ? (error ?? "This assessment could not be prepared.") : null);
  const [job, setJob] = useState<AttemptStatusData["job"]>(null);
  const [lost, setLost] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [run, setRun] = useState(0); // bump to restart polling after a retry

  useEffect(() => {
    if (failed) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const tick = async () => {
      try {
        const s = await fetchAttemptStatus(attemptId);
        if (stop) return;
        failures = 0;
        setLost(false);
        setJob(s.job);
        if (s.status === "generation_failed") return setFailed(s.error ?? s.job?.error ?? "This assessment could not be prepared.");
        if (s.status !== "generating") return router.refresh();
        // The worker stopped without marking the attempt: surface its error rather than spinning forever.
        if (s.job?.status === "failed") return setFailed(s.job.error ?? "This assessment could not be prepared.");
      } catch {
        if (stop) return;
        if (++failures >= 4) setLost(true);
      }
      if (!stop) timer = setTimeout(tick, 1500);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [attemptId, failed, router, run]);

  const retry = async () => {
    setRetrying(true);
    try {
      const res = await retryGenerationAction(attemptId);
      if (res.ok) {
        setJob(null);
        setFailed(null);
        setRun((n) => n + 1);
      } else toast.error(res.error);
    } catch {
      toast.error("We could not reach the server. Check your connection and try again.");
    }
    setRetrying(false);
  };

  const eyebrow = kind === "practice" ? "Practice set" : meta.position ? `Stage ${String(meta.position).padStart(2, "0")}` : "Assessment";

  if (failed) {
    return (
      <Shell eyebrow={eyebrow} title={meta.title} subtitle={meta.targetTitle ? `For ${meta.targetTitle}` : undefined}>
        <Alert tone="danger" title="Your assessment could not be prepared">
          {failed}
        </Alert>
        <p className="text-sm text-muted-foreground">No attempt has been counted and no placeholder questions are used. You can try again now, or come back later.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={retry} loading={retrying}>
            <RotateCcw aria-hidden /> Try again
          </Button>
          <Button asChild variant="outline">
            <Link href={kind === "practice" ? "/dashboard/practice" : "/dashboard/assessments"}>Back to {kind === "practice" ? "Practice Center" : "pathway"}</Link>
          </Button>
        </div>
      </Shell>
    );
  }

  const progress = job?.progress ?? 0;
  return (
    <Shell eyebrow={eyebrow} title={meta.title} subtitle={`Writing a new set of questions${meta.targetTitle ? ` for ${meta.targetTitle}` : ""}. This usually takes under a minute.`}>
      <Card>
        <CardContent className="p-5 sm:p-6" role="status" aria-live="polite">
          <div className="mb-3 flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 font-semibold">
              <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
              <span className="truncate">{job?.stage ?? "Queued"}</span>
            </span>
            <span className="tnum text-xs text-muted-foreground">{progress}%</span>
          </div>
          <Progress value={progress} label="Assessment preparation progress" className="h-2" />
        </CardContent>
      </Card>
      {lost && (
        <Alert tone="warning" title="Connection interrupted">
          We are having trouble reaching the server. Preparation continues on the server and this page will keep checking.
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        Each question is generated for this attempt, validated, and independently checked before you see it. You can leave this page; the assessment will be waiting on your pathway when it is ready, and the timer does not start until you begin.
      </p>
    </Shell>
  );
}

function ReadyPhase({ attemptId, meta, info, kind }: AttemptRunnerProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const begin = useCallback(async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await beginAttemptAction(attemptId);
      if (res.ok) return router.refresh();
      setError(res.error);
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    }
    setStarting(false);
  }, [attemptId, router]);

  const timed = Boolean(info.timeLimitMinutes);
  const facts = [
    { k: "Questions", v: String(info.questionCount) },
    { k: "Total marks", v: String(info.totalMarks) },
    { k: "Time limit", v: timed ? `${info.timeLimitMinutes} min` : "Untimed" },
    kind === "stage" ? { k: "Pass mark", v: `${info.passingScore}%` } : { k: "Estimated time", v: `${info.estimatedMinutes} min` },
  ];
  const rules = [
    kind === "stage"
      ? `To pass you need ${info.passingScore}% overall${info.minEssentialScore > 0 ? ` and at least ${info.minEssentialScore}% on every essential skill that is tested` : ""}.`
      : "Practice sets have no pass mark. Your result is recorded as evidence in your skill matrix but does not unlock stages.",
    timed
      ? `You have ${info.timeLimitMinutes} minutes. The timer runs on the server from the moment you begin, keeps running if you close the page, and submits your saved answers automatically when it reaches zero.`
      : `This set is untimed. Most people need about ${info.estimatedMinutes} minutes.`,
    "Answers are saved automatically as you work. You can refresh or reopen this page and carry on where you left off.",
    "Correct answers, explanations and feedback are shown only after you submit.",
    "There is no negative marking: a wrong or blank answer scores zero for that question. The one exception is “select all that apply” questions, where each wrong pick reduces the credit for that question (never below zero).",
    "You can move freely between questions and flag any you want to revisit before submitting.",
  ];

  return (
    <Shell eyebrow={kind === "practice" ? "Practice set" : meta.position ? `Stage ${String(meta.position).padStart(2, "0")} · Attempt ${info.attemptNo}` : `Attempt ${info.attemptNo}`} title={meta.title} subtitle={meta.targetTitle ? `Target role: ${meta.targetTitle}` : undefined}>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
        {facts.map((f) => (
          <div key={f.k} className="bg-card px-4 py-4">
            <dt className="eyebrow">{f.k}</dt>
            <dd className="tnum mt-1.5 font-serif text-2xl font-medium tracking-tight">{f.v}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="instructions-heading">
        <h2 id="instructions-heading" className="mb-3 text-[15px] font-bold tracking-tight">
          Before you begin
        </h2>
        <ol className="space-y-2.5 text-sm text-muted-foreground">
          {rules.map((r, i) => (
            <li key={i} className="flex gap-3">
              <span className="tnum mt-px w-5 shrink-0 font-semibold text-foreground">{String(i + 1).padStart(2, "0")}</span>
              <span>{r}</span>
            </li>
          ))}
        </ol>
      </section>

      {meta.objectives.length > 0 && (
        <section aria-labelledby="objectives-heading">
          <h2 id="objectives-heading" className="mb-3 text-[15px] font-bold tracking-tight">
            What this {kind === "practice" ? "set" : "stage"} measures
          </h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {meta.objectives.map((o) => (
              <li key={o} className="flex gap-2.5">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-gold" aria-hidden />
                <span>{o}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <Alert tone="danger" title="The assessment could not be started">
          {error}
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Button size="lg" onClick={begin} loading={starting}>
          Begin assessment <ArrowRight aria-hidden />
        </Button>
        <Button asChild variant="ghost" size="lg">
          <Link href={kind === "practice" ? "/dashboard/practice" : "/dashboard/assessments"}>Not now</Link>
        </Button>
        {timed && <Badge tone="warning">Timer starts when you begin</Badge>}
      </div>
    </Shell>
  );
}
