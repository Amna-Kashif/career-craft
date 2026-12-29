"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type JobState = { status: "queued" | "running" | "succeeded" | "failed"; stage: string; progress: number; error: string | null };

/** Polls a background job the user owns and reports real server-side progress. */
export function useJob(jobId: string | null, onDone?: (ok: boolean) => void) {
  const [state, setState] = useState<JobState | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        const json = await res.json();
        if (stop) return;
        if (!json.ok) throw new Error(json.error);
        failures = 0;
        setState(json.data);
        if (json.data.status === "succeeded" || json.data.status === "failed") return done.current?.(json.data.status === "succeeded");
      } catch {
        if (++failures >= 6 && !stop) {
          setState({ status: "failed", stage: "Failed", progress: 0, error: "We lost contact with the server. Check your connection and refresh the page." });
          return done.current?.(false);
        }
      }
      if (!stop) timer = setTimeout(tick, 1500);
    };
    // Reset when a new job starts: synchronises UI state with the external job being polled.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ status: "queued", stage: "Queued", progress: 0, error: null });
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [jobId]);
  return jobId ? state : null;
}

export function JobProgress({ jobId, onDone, label, className, onRetry }: { jobId: string | null; onDone?: (ok: boolean) => void; label?: string; className?: string; onRetry?: () => void }) {
  const state = useJob(jobId, onDone);
  if (!jobId || !state) return null;
  if (state.status === "failed") {
    return (
      <Alert tone="danger" title={label ? `${label} failed` : "This task failed"} className={className} action={onRetry ? <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button> : undefined}>
        {state.error ?? "Please try again."}
      </Alert>
    );
  }
  if (state.status === "succeeded") return null;
  return (
    <div role="status" aria-live="polite" className={cn("rounded-md border border-border bg-card p-4", className)}>
      <div className="mb-2.5 flex items-center justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-center gap-2 font-semibold">
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
          <span className="truncate">{state.stage}</span>
        </span>
        <span className="tnum text-xs text-muted-foreground">{state.progress}%</span>
      </div>
      <Progress value={state.progress} label={label ?? state.stage} />
    </div>
  );
}
