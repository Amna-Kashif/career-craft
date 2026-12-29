import Link from "next/link";
import { ArrowRight, Check, ChevronDown, CircleDot, Clock, FileText, ListChecks, Lock, RotateCcw, Target } from "lucide-react";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ATTEMPT_STATUS_LABEL, num } from "./shared";
import { StartStageButton } from "./start-buttons";

export type PathwayStage = {
  assessmentId: string;
  key: string;
  position: number;
  title: string;
  description: string;
  objectives: string[];
  passingScore: number;
  minEssentialScore: number;
  questionCount: number;
  timeLimitMinutes: number | null;
  status: "locked" | "available" | "passed";
  bestScore: number | null;
  lastScore: number | null;
  attemptsCount: number;
  passedAtLabel: string | null;
  lockedReason: string | null;
  openAttempt: { id: string; status: string; error: string | null } | null;
};

const STATE = {
  passed: { label: "Completed", tone: "success" as const, icon: Check },
  available: { label: "Current stage", tone: "gold" as const, icon: CircleDot },
  locked: { label: "Locked", tone: "neutral" as const, icon: Lock },
};

function remaining(s: PathwayStage): string {
  const isProfile = s.key === "profile_review";
  if (s.status === "passed") return isProfile ? "Complete. Your confirmed profile and role match feed the CV relevance component of your readiness score." : "Passed. You can still retake this stage to raise your best score; your best completed attempt is the one that counts.";
  if (isProfile) return "Upload a CV, confirm the extracted profile, choose a target role and run the CV-to-role comparison.";
  const essential = s.minEssentialScore > 0 ? ` and at least ${s.minEssentialScore}% on every essential skill tested` : "";
  if (s.attemptsCount > 0 && s.bestScore !== null) {
    const short = s.passingScore - s.bestScore;
    return short > 0
      ? `Your best score is ${num(s.bestScore)}%, ${num(short)} points below the pass mark. Score ${s.passingScore}% overall${essential} to pass.`
      : `Your best score meets the pass mark, but an essential skill was below the minimum. Score ${s.passingScore}% overall${essential} to pass.`;
  }
  return `Score ${s.passingScore}% overall${essential} to pass.`;
}

function StageAction({ s }: { s: PathwayStage }) {
  const reasonId = `stage-${s.position}-reason`;
  if (s.key === "profile_review") {
    if (s.status === "passed") {
      return (
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/targets">Review role match</Link>
        </Button>
      );
    }
    return (
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link href="/dashboard/cvs">
            <FileText aria-hidden /> Open My CVs
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/targets">
            <Target aria-hidden /> Open Target Roles
          </Link>
        </Button>
      </div>
    );
  }
  if (s.status === "locked") {
    return (
      <div className="space-y-2">
        <Button variant="secondary" size="sm" disabled aria-describedby={reasonId}>
          <Lock aria-hidden /> Locked
        </Button>
        <p id={reasonId} className="text-xs text-muted-foreground">
          {s.lockedReason ?? "Pass the earlier stages to unlock this one."}
        </p>
      </div>
    );
  }
  if (s.openAttempt) {
    const graded = s.openAttempt.status === "grading";
    return (
      <div className="space-y-2">
        <Button asChild size="sm">
          <Link href={graded ? `/assessments/${s.openAttempt.id}/results` : `/assessments/${s.openAttempt.id}`}>
            {graded ? "View grading progress" : "Continue"} <ArrowRight aria-hidden />
          </Link>
        </Button>
        <p className="text-xs text-muted-foreground">
          Open attempt: {ATTEMPT_STATUS_LABEL[s.openAttempt.status] ?? s.openAttempt.status}.{s.openAttempt.error ? ` ${s.openAttempt.error}` : ""}
        </p>
      </div>
    );
  }
  return s.attemptsCount > 0 ? (
    <StartStageButton assessmentId={s.assessmentId} size="sm" variant={s.status === "passed" ? "outline" : "primary"}>
      <RotateCcw aria-hidden /> Retake with new questions
    </StartStageButton>
  ) : (
    <StartStageButton assessmentId={s.assessmentId} size="sm">
      Start assessment <ArrowRight aria-hidden />
    </StartStageButton>
  );
}

export function PathwayTimeline({ stages }: { stages: PathwayStage[] }) {
  return (
    <ol className="relative">
      {stages.map((s, i) => {
        const st = STATE[s.status];
        const Icon = st.icon;
        const isProfile = s.key === "profile_review";
        const last = i === stages.length - 1;
        return (
          <li key={s.assessmentId} className="relative flex gap-4 pb-6 sm:gap-6" aria-current={s.status === "available" ? "step" : undefined}>
            {/* Rail */}
            <div className="flex flex-col items-center" aria-hidden>
              <div
                className={cn(
                  "tnum grid size-10 shrink-0 place-items-center rounded-md border font-serif text-[15px] font-medium",
                  s.status === "passed" && "border-success/40 bg-success/10 text-success",
                  s.status === "available" && "border-primary bg-primary text-primary-foreground",
                  s.status === "locked" && "border-dashed border-input bg-muted text-muted-foreground",
                )}
              >
                {String(s.position).padStart(2, "0")}
              </div>
              {!last && <div className={cn("mt-2 w-px flex-1", s.status === "passed" ? "bg-success/40" : "border-l border-dashed border-input")} />}
            </div>

            <article
              className={cn(
                "min-w-0 flex-1 rounded-lg border bg-card shadow-soft",
                s.status === "available" ? "border-primary/40" : "border-border",
                s.status === "locked" && "bg-card/60 shadow-none",
              )}
            >
              <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <p className="eyebrow">Stage {String(s.position).padStart(2, "0")}</p>
                    <Badge tone={st.tone}>
                      <Icon className="size-3" aria-hidden /> {st.label}
                    </Badge>
                    {s.passedAtLabel && <span className="text-xs text-muted-foreground">Passed {s.passedAtLabel}</span>}
                  </div>
                  <h3 className={cn("font-serif text-xl font-medium tracking-tight", s.status === "locked" && "text-muted-foreground")}>{s.title}</h3>
                  {s.description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{s.description}</p>}
                </div>
                <div className="shrink-0 lg:max-w-64 lg:text-right [&>div]:lg:items-end">
                  <StageAction s={s} />
                </div>
              </div>

              {!isProfile && (
                <dl className="grid grid-cols-2 gap-px border-t border-border bg-border text-sm sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { k: "Best score", v: s.bestScore !== null && s.attemptsCount > 0 ? `${num(s.bestScore)}%` : "—" },
                    { k: "Last score", v: s.lastScore !== null && s.attemptsCount > 0 ? `${num(s.lastScore)}%` : "—" },
                    { k: "Attempts", v: String(s.attemptsCount) },
                    { k: "Pass mark", v: `${s.passingScore}%` },
                    { k: "Questions", v: String(s.questionCount) },
                    { k: "Time limit", v: s.timeLimitMinutes ? `${s.timeLimitMinutes} min` : "Untimed" },
                  ].map((m) => (
                    <div key={m.k} className="bg-card px-5 py-3 sm:px-6">
                      <dt className="eyebrow">{m.k}</dt>
                      <dd className="tnum mt-1 font-semibold">{m.v}</dd>
                    </div>
                  ))}
                </dl>
              )}

              <div className="space-y-3 border-t border-border px-5 py-4 text-sm sm:px-6">
                <p className="flex gap-2 text-muted-foreground">
                  {isProfile ? <ListChecks className="mt-0.5 size-4 shrink-0" aria-hidden /> : <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />}
                  <span>
                    <span className="font-semibold text-foreground">{s.status === "passed" ? "Status: " : "Remaining requirement: "}</span>
                    {remaining(s)}
                  </span>
                </p>
                {s.objectives.length > 0 && (
                  <details className="group">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                      Learning objectives ({s.objectives.length})
                    </summary>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {s.objectives.map((o) => (
                        <li key={o} className="flex gap-2 text-muted-foreground">
                          <span className="mt-2 size-1 shrink-0 rounded-full bg-gold" aria-hidden />
                          <span>{o}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </article>
          </li>
        );
      })}
    </ol>
  );
}
