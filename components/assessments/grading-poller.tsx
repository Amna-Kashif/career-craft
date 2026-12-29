"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Alert, Card, CardContent, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { retryGradingAction } from "@/lib/actions/assessments";
import { fetchAttemptStatus, type AttemptStatusData } from "./attempt-status";

/** Shown while written answers are evaluated. Polls the real grading job and refreshes when the result exists. */
export function GradingPoller({ attemptId, initialError }: { attemptId: string; initialError: string | null }) {
  const router = useRouter();
  const [job, setJob] = useState<AttemptStatusData["job"]>(null);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  const [lost, setLost] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (error) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const tick = async () => {
      try {
        const s = await fetchAttemptStatus(attemptId);
        if (stop) return;
        failures = 0;
        setLost(false);
        setSeen(true);
        setJob(s.job);
        if (s.status !== "grading") return router.refresh();
        // The stored error stays on the attempt until grading succeeds, so only treat it as current when no job is working on it.
        const working = s.job?.status === "queued" || s.job?.status === "running";
        if (!working && (s.job?.status === "failed" || s.error)) return setError(s.error ?? s.job?.error ?? "Grading did not finish.");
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
  }, [attemptId, error, router, run]);

  const retry = async () => {
    setRetrying(true);
    try {
      const res = await retryGradingAction(attemptId);
      if (res.ok) {
        setJob(null);
        setError(null);
        setRun((n) => n + 1);
      } else toast.error(res.error);
    } catch {
      toast.error("We could not reach the server. Check your connection and try again.");
    }
    setRetrying(false);
  };

  if (error) {
    return (
      <div className="space-y-4">
        <Alert tone="danger" title="Grading is not finished yet">
          {error}
        </Alert>
        <p className="text-sm text-muted-foreground">Your answers are stored safely and objective questions are already marked. No estimated or placeholder marks are shown for written answers; retry when you are ready.</p>
        <Button onClick={retry} loading={retrying}>
          <RotateCcw aria-hidden /> Retry grading
        </Button>
      </div>
    );
  }

  const progress = job?.progress ?? 0;
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-5 sm:p-6" role="status" aria-live="polite">
          <div className="mb-3 flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 font-semibold">
              <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
              <span className="truncate">{job?.stage ?? (seen ? "Waiting for the grader" : initialError ? "Checking grading status" : "Submitting your answers")}</span>
            </span>
            <span className="tnum text-xs text-muted-foreground">{progress}%</span>
          </div>
          <Progress value={progress} label="Grading progress" className="h-2" />
        </CardContent>
      </Card>
      {lost && (
        <Alert tone="warning" title="Connection interrupted">
          We are having trouble reaching the server. Grading continues on the server and this page will keep checking.
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">Objective questions are marked instantly. Written answers are evaluated against each question’s rubric, which usually takes under a minute. You can leave this page; you will be notified when your result is ready.</p>
    </div>
  );
}
