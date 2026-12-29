"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Route } from "lucide-react";
import { toast } from "sonner";
import { JobProgress } from "@/components/job-progress";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requestRoadmapAction } from "@/lib/actions/assessments";

/** Picks weekly study hours and asks the server to build (or rebuild) the roadmap from measured results. This is quick and does not wait for AI. */
export function RoadmapGenerator({ defaultHours, mode }: { defaultHours: number; mode: "create" | "update" }) {
  const router = useRouter();
  const id = useId();
  const [hours, setHours] = useState(Math.min(20, Math.max(2, defaultHours)));
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = starting || jobId !== null;

  const start = async () => {
    setStarting(true);
    setError(null);
    setJobId(null);
    try {
      const res = await requestRoadmapAction(hours);
      if (res.ok) setJobId(res.data.jobId);
      else setError(res.error);
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    }
    setStarting(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <label htmlFor={id} className="text-[13px] font-semibold">
              Study time per week
            </label>
            <output htmlFor={id} className="tnum font-serif text-xl font-medium">
              {hours} h
            </output>
          </div>
          <input
            id={id}
            type="range"
            min={2}
            max={20}
            step={1}
            value={hours}
            disabled={busy}
            onChange={(e) => setHours(Number(e.target.value))}
            aria-valuetext={`${hours} hours per week`}
            className="h-2 w-full cursor-pointer appearance-none rounded-full bg-muted accent-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60"
          />
          <div className="tnum mt-1 flex justify-between text-xs text-muted-foreground" aria-hidden>
            <span>2 h</span>
            <span>20 h</span>
          </div>
        </div>
        <Button onClick={start} loading={starting} disabled={busy} variant={mode === "update" ? "outline" : "primary"}>
          {mode === "update" ? <RefreshCw aria-hidden /> : <Route aria-hidden />}
          {mode === "update" ? "Update roadmap" : "Build my roadmap"}
        </Button>
      </div>

      {error && (
        <Alert
          tone="danger"
          title="The roadmap could not be requested"
          action={
            <Button size="sm" variant="outline" onClick={start} loading={starting}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      <JobProgress
        jobId={jobId}
        label="Building your roadmap"
        onRetry={start}
        onDone={(ok) => {
          if (!ok) return; // the failure and its message stay visible with a retry button
          setJobId(null);
          toast.success(mode === "update" ? "Your roadmap has been updated." : "Your roadmap is ready.");
          router.refresh();
        }}
      />
    </div>
  );
}
