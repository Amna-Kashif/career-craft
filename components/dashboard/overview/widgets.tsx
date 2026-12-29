import Link from "next/link";
import { ArrowRight, Check, Lock } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";

/** Thin SVG ring. `value` null renders an empty track — never a fake zero. */
export function ReadinessRing({ value, provisional, size = 148 }: { value: number | null; provisional?: boolean; size?: number }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        {value !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={provisional ? "var(--sage)" : "var(--primary)"}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(v / 100) * c} ${c}`}
            {...(provisional ? { strokeOpacity: 0.9 } : {})}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="tnum font-serif text-4xl leading-none font-medium tracking-tight">{value === null ? "—" : Math.round(v)}</p>
          <p className="eyebrow mt-1.5">{value === null ? "No score yet" : provisional ? "Provisional" : "out of 100"}</p>
        </div>
      </div>
    </div>
  );
}

export type StripStage = { key: string; position: number; title: string; status: "locked" | "available" | "passed"; bestScore: number | null; lastScore: number | null; attemptsCount: number };

/** Compact six-stage pathway strip: passed / current / locked with real scores only. */
export function StageStrip({ stages }: { stages: StripStage[] }) {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {stages.map((s) => {
        const score = s.key === "profile_review" ? null : (s.bestScore ?? s.lastScore);
        return (
          <li
            key={s.key}
            aria-current={s.status === "available" ? "step" : undefined}
            className={cn(
              "rounded-md border p-3",
              s.status === "passed" && "border-success/25 bg-success/5",
              s.status === "available" && "border-primary bg-accent",
              s.status === "locked" && "border-border bg-muted/40 text-muted-foreground",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow">Stage {s.position}</span>
              {s.status === "passed" ? <Check className="size-3.5 text-success" aria-hidden /> : s.status === "locked" ? <Lock className="size-3.5" aria-hidden /> : <span className="size-2 rounded-full bg-primary" aria-hidden />}
            </div>
            <p className="mt-1.5 text-[13px] leading-snug font-semibold">{s.title}</p>
            <p className="tnum mt-1 text-xs text-muted-foreground">
              {s.status === "passed" ? (score !== null ? `Passed · ${Math.round(score)}%` : "Completed") : s.status === "available" ? (s.attemptsCount > 0 && score !== null ? `Current · last ${Math.round(s.lastScore ?? score)}%` : "Current") : "Locked"}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export type ChecklistStep = { title: string; body: string; done: boolean; href: string; cta: string };

/** Onboarding checklist. Completion reflects database state; the first incomplete step is the only actionable one. */
export function GetStarted({ steps }: { steps: ChecklistStep[] }) {
  const firstOpen = steps.findIndex((s) => !s.done);
  const done = steps.filter((s) => s.done).length;
  return (
    <section aria-labelledby="get-started" className="rounded-lg border border-border bg-card shadow-soft">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border p-5 sm:p-6">
        <div>
          <p className="eyebrow">Get started</p>
          <h2 id="get-started" className="display mt-2 text-2xl">
            Four steps to your first assessment
          </h2>
        </div>
        <p className="tnum text-sm text-muted-foreground">
          {done} of {steps.length} complete
        </p>
      </div>
      <ol className="divide-y divide-border">
        {steps.map((s, i) => {
          const active = i === firstOpen;
          return (
            <li key={s.title} className={cn("flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:gap-5 sm:px-6", !s.done && !active && "opacity-60")}>
              <span
                className={cn(
                  "tnum grid size-8 shrink-0 place-items-center rounded-full border text-sm font-bold",
                  s.done ? "border-success/30 bg-success/10 text-success" : active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
                )}
                aria-hidden
              >
                {s.done ? <Check className="size-4" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold">
                  {s.title}
                  <span className="sr-only">{s.done ? " (complete)" : active ? " (next step)" : " (not started)"}</span>
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">{s.body}</p>
              </div>
              {active && (
                <Link href={s.href} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90">
                  {s.cta}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              )}
              {s.done && <span className="text-xs font-semibold tracking-wide text-success uppercase">Done</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function CompetencyList({ rows, tone }: { rows: { name: string; assessed: number | null; requiredProficiency: number }[]; tone: "strong" | "weak" }) {
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => {
        const v = r.assessed ?? 0;
        return (
          <li key={r.name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold">{r.name}</span>
              <span className="tnum shrink-0 text-muted-foreground">
                {Math.round(v)}% <span className="text-xs">/ target {r.requiredProficiency}%</span>
              </span>
            </div>
            <div className="relative mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.name}: assessed ${Math.round(v)} percent, target ${r.requiredProficiency} percent`}>
              <div className={cn("h-full rounded-full", tone === "strong" ? "bg-primary" : v >= r.requiredProficiency ? "bg-primary" : "bg-warning")} style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type TopicItem = { categorySlug: string; categoryName: string; subcategorySlug: string; subcategoryName: string; questions: number; correct: number; percent: number };

/** Topic performance from stored answers. `weak` adds a practice link per topic. */
export function TopicList({ rows, tone }: { rows: TopicItem[]; tone: "strong" | "weak" }) {
  return (
    <ul className="space-y-3.5">
      {rows.map((t) => (
        <li key={`${t.categorySlug}/${t.subcategorySlug}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">{t.subcategoryName}</span>
            <span className="tnum shrink-0 text-muted-foreground">{Math.round(t.percent)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${t.subcategoryName}: ${Math.round(t.percent)} percent, ${t.correct} of ${t.questions} correct`}>
            <div className={cn("h-full rounded-full", tone === "strong" ? "bg-success" : "bg-destructive")} style={{ width: `${Math.max(0, Math.min(100, t.percent))}%` }} />
          </div>
          <p className="tnum mt-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              {t.categoryName} · {t.correct} of {t.questions} correct
            </span>
            <Link href={`/dashboard/practice?category=${encodeURIComponent(t.categorySlug)}&subcategory=${encodeURIComponent(t.subcategorySlug)}`} className="shrink-0 font-semibold text-primary hover:underline">
              Practise<span className="sr-only"> {t.subcategoryName}</span>
            </Link>
          </p>
        </li>
      ))}
    </ul>
  );
}

export type HistoryRow = { id: string; kind: "stage" | "practice"; practiceCompetency: string | null; attemptNo: number; status: string; createdAt: Date; score: number | null; passed: boolean | null; stageTitle: string | null };

/** Recent attempts of both kinds with real scores and outcomes. */
export function HistoryTable({ rows }: { rows: HistoryRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <caption className="sr-only">Recent assessment and practice attempts</caption>
        <thead>
          <tr className="border-b border-border">
            {["Type", "Attempt", "Date", "Score", "Outcome", ""].map((h, i) => (
              <th key={i} scope="col" className="eyebrow py-2.5 pr-4 font-bold">
                {h || <span className="sr-only">Results</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const graded = a.status === "graded" && a.score !== null;
            const label = a.kind === "practice" ? (a.practiceCompetency ?? "Practice") : (a.stageTitle ?? "Stage assessment");
            return (
              <tr key={a.id} className="border-b border-border last:border-0">
                <th scope="row" className="py-3 pr-4 font-semibold">
                  <span className="eyebrow mr-2 align-middle">{a.kind === "practice" ? "Practice" : "Stage"}</span>
                  {label}
                </th>
                <td className="tnum py-3 pr-4 text-muted-foreground">#{a.attemptNo}</td>
                <td className="tnum py-3 pr-4 whitespace-nowrap text-muted-foreground">{formatDate(a.createdAt)}</td>
                <td className="tnum py-3 pr-4 font-semibold">{graded ? `${Math.round(a.score as number)}%` : "—"}</td>
                <td className="py-3 pr-4">
                  {graded ? (
                    a.kind === "practice" ? (
                      <span className="text-muted-foreground">Practice</span>
                    ) : (
                      <span className={a.passed ? "font-semibold text-success" : "font-semibold text-warning"}>{a.passed ? "Passed" : "Not passed"}</span>
                    )
                  ) : (
                    <span className="text-muted-foreground">{a.status === "grading" ? "Being graded" : "Not finished"}</span>
                  )}
                </td>
                <td className="py-3 text-right whitespace-nowrap">
                  <Link href={graded ? `/assessments/${a.id}/results` : `/assessments/${a.id}`} className="font-semibold text-primary hover:underline">
                    {graded ? "Results" : "Open"}
                    <span className="sr-only">
                      {" "}
                      for {label} attempt {a.attemptNo}
                    </span>
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
