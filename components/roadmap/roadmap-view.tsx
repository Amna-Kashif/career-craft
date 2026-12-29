"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Dumbbell, ExternalLink, Flag, Mic } from "lucide-react";
import { toast } from "sonner";
import { minutesLabel } from "@/components/assessments/shared";
import { Badge, type BadgeTone, Progress } from "@/components/ui/card";
import { setTaskStatusAction } from "@/lib/actions/assessments";
import { cn } from "@/lib/utils";

export type RoadmapTask = {
  id: string;
  week: number;
  title: string;
  description: string;
  type: "learn" | "practice" | "mini_assessment" | "revision" | "interview" | "milestone";
  competency: string;
  estimatedMinutes: number;
  status: "todo" | "done" | "skipped";
  resource: { title: string; url: string; provider: string } | null;
};

const TYPE: Record<RoadmapTask["type"], { label: string; tone: BadgeTone }> = {
  learn: { label: "Learn", tone: "primary" },
  practice: { label: "Practice", tone: "neutral" },
  mini_assessment: { label: "Mini-assessment", tone: "gold" },
  revision: { label: "Revision", tone: "neutral" },
  interview: { label: "Interview practice", tone: "outline" },
  milestone: { label: "Milestone", tone: "success" },
};

export function RoadmapView({ tasks, weekThemes, hoursPerWeek }: { tasks: RoadmapTask[]; weekThemes: { week: number; theme: string; milestone: string }[]; hoursPerWeek: number }) {
  const router = useRouter();
  const [local, setStatus] = useState<Record<string, RoadmapTask["status"]>>({});
  // Local (optimistic) values win; anything untouched follows the server.
  const status = useMemo(() => Object.fromEntries(tasks.map((t) => [t.id, local[t.id] ?? t.status])) as Record<string, RoadmapTask["status"]>, [tasks, local]);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const seq = useRef(new Map<string, number>());

  const toggle = async (task: RoadmapTask, done: boolean) => {
    const next = done ? "done" : "todo";
    const previous = status[task.id];
    const n = (seq.current.get(task.id) ?? 0) + 1;
    seq.current.set(task.id, n);
    // Optimistic: the box changes immediately and is rolled back if the server refuses.
    setStatus((s) => ({ ...s, [task.id]: next }));
    setPending((p) => new Set(p).add(task.id));
    let failed: string | null = null;
    try {
      const res = await setTaskStatusAction(task.id, next);
      if (!res.ok) failed = res.error;
    } catch {
      failed = "We could not reach the server. Your change was not saved.";
    }
    if (seq.current.get(task.id) !== n) return; // a newer click on the same task supersedes this one
    setPending((p) => {
      const copy = new Set(p);
      copy.delete(task.id);
      return copy;
    });
    if (failed) {
      setStatus((s) => ({ ...s, [task.id]: previous }));
      toast.error(failed);
    } else router.refresh();
  };

  const stats = useMemo(() => {
    let done = 0;
    let todo = 0;
    let skipped = 0;
    let remainingMinutes = 0;
    let doneMinutes = 0;
    for (const t of tasks) {
      const s = status[t.id];
      if (s === "done") {
        done++;
        doneMinutes += t.estimatedMinutes;
      } else if (s === "skipped") skipped++;
      else {
        todo++;
        remainingMinutes += t.estimatedMinutes;
      }
    }
    const total = done + todo;
    return { done, todo, skipped, total, remainingMinutes, doneMinutes, percent: total > 0 ? Math.round((done / total) * 100) : 0, weeksLeft: remainingMinutes > 0 ? Math.max(1, Math.ceil(remainingMinutes / 60 / Math.max(1, hoursPerWeek))) : 0 };
  }, [tasks, status, hoursPerWeek]);

  const weeks = useMemo(() => [...new Set([...weekThemes.map((w) => w.week), ...tasks.map((t) => t.week)])].sort((a, b) => a - b), [weekThemes, tasks]);

  return (
    <div>
      <dl className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        {[
          { k: "Study time", v: `${hoursPerWeek} h / week`, hint: "The pace this plan was built for" },
          { k: "Tasks complete", v: `${stats.done} of ${stats.total}`, hint: stats.skipped ? `${stats.skipped} skipped as already demonstrated` : "Skipped tasks are not counted" },
          { k: "Time remaining", v: stats.remainingMinutes > 0 ? minutesLabel(stats.remainingMinutes) : "None", hint: `${minutesLabel(stats.doneMinutes)} completed` },
          { k: "Estimated completion", v: stats.total === 0 ? "—" : stats.weeksLeft === 0 ? "Complete" : `About ${stats.weeksLeft} week${stats.weeksLeft === 1 ? "" : "s"}`, hint: `Remaining time ÷ ${hoursPerWeek} h per week` },
        ].map((m) => (
          <div key={m.k} className="bg-card p-5">
            <dt className="eyebrow">{m.k}</dt>
            <dd className="tnum mt-1.5 font-serif text-2xl font-medium tracking-tight">{m.v}</dd>
            <dd className="mt-1 text-xs text-muted-foreground">{m.hint}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-8 flex items-center gap-3">
        <Progress value={stats.percent} tone="success" label="Roadmap tasks completed" className="h-2" />
        <span className="tnum shrink-0 text-sm font-bold" aria-hidden>
          {stats.percent}%
        </span>
      </div>

      <ol className="space-y-6">
        {weeks.map((week) => {
          const theme = weekThemes.find((w) => w.week === week);
          const weekTasks = tasks.filter((t) => t.week === week);
          const active = weekTasks.filter((t) => status[t.id] !== "skipped");
          const weekDone = active.filter((t) => status[t.id] === "done").length;
          const weekMinutes = active.reduce((s, t) => s + t.estimatedMinutes, 0);
          const complete = active.length > 0 && weekDone === active.length;
          return (
            <li key={week}>
              <section aria-labelledby={`week-${week}`} className="rounded-lg border border-border bg-card shadow-soft">
                <header className="flex flex-col gap-3 border-b border-border p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
                  <div className="min-w-0">
                    <p className="eyebrow">Week {String(week).padStart(2, "0")}</p>
                    <h2 id={`week-${week}`} className="mt-1 font-serif text-xl font-medium tracking-tight">
                      {theme?.theme || `Week ${week}`}
                    </h2>
                    {theme?.milestone && (
                      <p className="mt-2 flex gap-2 text-sm text-muted-foreground">
                        <Flag className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
                        <span>
                          <span className="font-semibold text-foreground">Milestone: </span>
                          {theme.milestone}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-sm">
                    <span className="tnum text-muted-foreground">
                      {weekDone} of {active.length} done · {minutesLabel(weekMinutes)}
                    </span>
                    {complete && <Badge tone="success">Complete</Badge>}
                  </div>
                </header>
                {weekTasks.length === 0 ? (
                  <p className="p-5 text-sm text-muted-foreground sm:p-6">No tasks were planned for this week.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {weekTasks.map((t) => {
                      const s = status[t.id];
                      const skipped = s === "skipped";
                      const done = s === "done";
                      const type = TYPE[t.type] ?? TYPE.learn;
                      const boxId = `task-${t.id}`;
                      return (
                        <li key={t.id} className={cn("flex gap-4 p-5 sm:px-6", skipped && "bg-muted/30")}>
                          <div className="pt-0.5">
                            {skipped ? (
                              <span className="block size-5 rounded-sm border border-dashed border-input" aria-hidden />
                            ) : (
                              <input
                                id={boxId}
                                type="checkbox"
                                checked={done}
                                onChange={(e) => void toggle(t, e.target.checked)}
                                aria-busy={pending.has(t.id) || undefined}
                                aria-describedby={`${boxId}-meta`}
                                className="size-5 cursor-pointer rounded-sm accent-[var(--primary)]"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                              {skipped ? (
                                <span className="text-[15px] font-semibold text-muted-foreground line-through">{t.title}</span>
                              ) : (
                                <label htmlFor={boxId} className={cn("cursor-pointer text-[15px] font-semibold", done && "text-muted-foreground line-through")}>
                                  {t.title}
                                </label>
                              )}
                              {skipped && <Badge tone="success">Already demonstrated</Badge>}
                            </div>
                            <div id={`${boxId}-meta`} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                              <Badge tone={type.tone}>{type.label}</Badge>
                              {t.competency && <span className="font-semibold text-foreground">{t.competency}</span>}
                              <span className="tnum inline-flex items-center gap-1">
                                <Clock className="size-3.5" aria-hidden /> {minutesLabel(t.estimatedMinutes)}
                              </span>
                            </div>
                            {t.description && <p className={cn("mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground", skipped && "line-through")}>{t.description}</p>}
                            {skipped && <p className="mt-2 text-xs text-muted-foreground">Skipped automatically: a recent assessment showed you already meet this level.</p>}
                            {!skipped && (t.resource || t.type === "mini_assessment" || t.type === "interview") && (
                              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                                {t.resource && (
                                  <a href={t.resource.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-primary underline underline-offset-4 hover:no-underline">
                                    <ExternalLink className="size-3.5" aria-hidden />
                                    {t.resource.title}
                                    <span className="font-normal text-muted-foreground no-underline">· {t.resource.provider}</span>
                                    <span className="sr-only"> (verified resource, opens in a new tab)</span>
                                  </a>
                                )}
                                {t.type === "mini_assessment" && (
                                  <Link href={t.competency ? `/dashboard/practice?competency=${encodeURIComponent(t.competency)}` : "/dashboard/practice?mode=weak"} className="inline-flex items-center gap-1.5 font-semibold text-primary underline underline-offset-4 hover:no-underline">
                                    <Dumbbell className="size-3.5" aria-hidden /> {t.competency ? `Take a practice set on ${t.competency}` : "Practise your weak areas"}
                                  </Link>
                                )}
                                {t.type === "interview" && (
                                  <Link href="/interview-studio" className="inline-flex items-center gap-1.5 font-semibold text-primary underline underline-offset-4 hover:no-underline">
                                    <Mic className="size-3.5" aria-hidden /> Open Interview Studio
                                  </Link>
                                )}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
