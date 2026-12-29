import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, BarChart3, Download, Minus } from "lucide-react";
import { AnalyticsFilterBar, type AnalyticsFilterState } from "@/components/analytics/filter-bar";
import { STAGE_LABEL, minutesLabel, num } from "@/components/assessments/shared";
import { CompetencyBarsChart, DifficultyChart, ScoreHistoryChart, type CompetencyBar, type DifficultyPoint, type ScorePoint } from "@/components/charts/analytics-charts";
import { ReadinessHistoryChart, type ReadinessPoint } from "@/components/charts/readiness-history-chart";
import { NoTargetState } from "@/components/no-target";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, Progress, Stat } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getAnalytics, type AnalyticsFilters } from "@/lib/services/dashboard";
import { getActiveTarget } from "@/lib/services/targets";
import { cn, formatDate, formatDateTime, truncate } from "@/lib/utils";

export const metadata: Metadata = { title: "Progress Analytics" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseFilters(sp: SP): { state: AnalyticsFilterState; filters: AnalyticsFilters } {
  const rawRange = one(sp.range);
  const range = (["30", "90", "365", "custom"] as const).find((r) => r === rawRange) ?? "all";
  const from = ISO_DAY.test(one(sp.from)) ? one(sp.from) : "";
  const to = ISO_DAY.test(one(sp.to)) ? one(sp.to) : "";
  const kind = one(sp.kind) === "stage" ? "stage" : one(sp.kind) === "practice" ? "practice" : "";
  const category = one(sp.category) === "skill" ? "skill" : one(sp.category) === "tool" ? "tool" : "";
  const target = one(sp.target).slice(0, 80);

  const filters: AnalyticsFilters = {};
  if (range === "custom") {
    const f = from ? new Date(`${from}T00:00:00`) : null;
    const t = to ? new Date(`${to}T23:59:59.999`) : null;
    if (f && !Number.isNaN(f.getTime())) filters.from = f;
    if (t && !Number.isNaN(t.getTime())) filters.to = t;
  } else if (range !== "all") {
    filters.from = new Date(Date.now() - Number(range) * 24 * 60 * 60 * 1000);
  }
  if (target) filters.targetId = target;
  if (kind) filters.kind = kind;
  if (category) filters.category = category;
  return { state: { range, from, to, target, kind, category }, filters };
}

function hoursLabel(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes === 0 ? (seconds > 0 ? "< 1 min" : "0 min") : minutesLabel(minutes);
}

function EmptyChart({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireOnboardedUser();
  const active = await getActiveTarget(user.id);
  const header = <PageHeader eyebrow="Progress analytics" title="Your progress over time" description="Every figure here is calculated from your own graded attempts, completed roadmap tasks and interview sessions." />;
  if (!active) {
    return (
      <>
        {header}
        <NoTargetState purpose="Analytics are organised around your target roles." />
      </>
    );
  }

  const { state, filters } = parseFilters(sp);
  const a = await getAnalytics(user.id, filters);
  const selected = state.target ? (a.targets.find((t) => t.id === state.target) ?? null) : null;
  const readinessTarget = selected ?? active;
  const exportHref = `/api/export/report?type=analytics&targetId=${encodeURIComponent(readinessTarget.id)}`;
  const stageName = (key: string, practiceCompetency?: string | null) => (key === "practice" ? `Practice${practiceCompetency ? `: ${practiceCompetency}` : ""}` : (STAGE_LABEL[key] ?? key));
  const dayShort = (d: Date) => formatDate(d, { day: "numeric", month: "short" });

  const scorePoints: ScorePoint[] = a.results.map((r) => ({
    id: r.id,
    label: formatDateTime(r.createdAt),
    short: dayShort(r.createdAt),
    score: r.score,
    stage: stageName(r.stageKey, r.practiceCompetency),
    kind: r.stageKey === "practice" ? "practice" : "stage",
    passed: r.passed,
    attemptNo: r.attemptNo,
  }));
  const difficultyPoints: DifficultyPoint[] = a.results.map((r) => ({ id: r.id, label: formatDateTime(r.createdAt), short: dayShort(r.createdAt), difficulty: Math.round(r.difficultyTarget * 10) / 10, stage: stageName(r.stageKey, r.practiceCompetency), score: r.score }));
  const competencyBars: CompetencyBar[] = a.competencies.map((c) => ({ name: c.name, short: truncate(c.name, 20), percent: c.percent, attempts: c.attempts, change: c.change }));
  const readinessPoints: ReadinessPoint[] = a.readinessHistory
    .filter((h) => h.targetId === readinessTarget.id && (!filters.to || h.createdAt <= filters.to))
    .map((h) => ({ h, score: h.overallScore ?? h.provisionalScore }))
    .filter((x): x is { h: (typeof a.readinessHistory)[number]; score: number } => x.score !== null)
    .map(({ h, score }) => ({ id: h.id, label: formatDateTime(h.createdAt), short: dayShort(h.createdAt), score, final: h.overallScore !== null }));

  const strongest = a.competencies.slice(0, 3);
  const weakest = a.competencies.length > 3 ? [...a.competencies].reverse().slice(0, 3) : [];
  const improvements = [...a.improvements].reverse();
  const netImprovement = a.improvements.length ? Math.round(a.improvements.reduce((s, i) => s + i.delta, 0) * 10) / 10 : null;
  const t = a.totals;
  const noResults = a.results.length === 0;
  const filtered = state.range !== "all" || state.target !== "" || state.kind !== "" || state.category !== "";

  return (
    <>
      <PageHeader
        eyebrow="Progress analytics"
        title="Your progress over time"
        description="Every figure here is calculated from your own graded attempts, completed roadmap tasks and interview sessions."
        actions={
          <Button asChild variant="outline">
            <a href={exportHref} download>
              <Download aria-hidden /> Export PDF
            </a>
          </Button>
        }
      />

      <AnalyticsFilterBar state={state} targets={a.targets.map((x) => ({ id: x.id, title: x.title }))} />

      {state.target && !selected && (
        <p role="alert" className="mb-6 rounded-md border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          That target role could not be found, so no results match. Choose a role from the filter above.
        </p>
      )}

      {/* KPIs */}
      <Card className="mb-6">
        <CardContent className="grid gap-x-6 gap-y-7 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3 xl:grid-cols-6">
          <Stat label="Assessments completed" value={t.attempts} hint={`${t.stageAttempts} stage · ${t.attempts - t.stageAttempts} practice`} />
          <Stat label="Attempt success rate" value={t.successRate === null ? "—" : `${t.successRate}%`} hint={t.successRate === null ? "No stage attempts in this view" : `${t.passed} of ${t.stageAttempts} stage attempts passed`} />
          <Stat label="Average score" value={t.avgScore === null ? "—" : `${num(t.avgScore)}%`} hint={t.avgScore === null ? "No graded attempts in this view" : "Across the attempts in this view"} />
          <Stat label="Time in assessments" value={hoursLabel(t.practiceSeconds)} hint="From start to submission" />
          <Stat label="Learning time" value={minutesLabel(t.learningMinutes)} hint="Completed roadmap tasks · all time" />
          <Stat label="Interview sessions" value={t.interviewSessions} hint="All time" />
        </CardContent>
      </Card>

      {noResults && (
        <EmptyState
          icon={BarChart3}
          title={filtered ? "No graded attempts match these filters" : "No graded attempts yet"}
          description={filtered ? "Widen the date range or clear a filter to see your results. Charts are only drawn from real attempts." : "Your charts appear after your first graded assessment or practice set. Nothing is shown until there is real data behind it."}
          action={
            <>
              <Button asChild>
                <Link href="/dashboard/assessments">Open assessments</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/practice">Open Practice Center</Link>
              </Button>
            </>
          }
          className="mb-6"
        />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Readiness over time */}
        <Card>
          <CardHeader>
            <CardTitle>Readiness score over time</CardTitle>
            <CardDescription>For {readinessTarget.title}. A snapshot is stored after every graded attempt; provisional until every stage is complete.</CardDescription>
          </CardHeader>
          <CardContent>
            {readinessPoints.length >= 2 ? (
              <ReadinessHistoryChart points={readinessPoints} height={280} />
            ) : readinessPoints.length === 1 ? (
              <EmptyChart>
                One snapshot in this period: <span className="tnum font-semibold text-foreground">{readinessPoints[0].score}%</span> ({readinessPoints[0].final ? "final" : "provisional"}) on {readinessPoints[0].label}. A trend needs at least two.
              </EmptyChart>
            ) : (
              <EmptyChart>No readiness snapshots in this period.</EmptyChart>
            )}
          </CardContent>
        </Card>

        {/* Score history */}
        <Card>
          <CardHeader>
            <CardTitle>Assessment score history</CardTitle>
            <CardDescription>Each graded attempt in date order. Select a point for its stage and outcome.</CardDescription>
          </CardHeader>
          <CardContent>
            {scorePoints.length === 0 ? (
              <EmptyChart>No graded attempts in this view.</EmptyChart>
            ) : (
              <>
                <ScoreHistoryChart points={scorePoints} />
                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer font-semibold text-primary">View as table</summary>
                  <div className="mt-3 max-h-72 overflow-auto">
                    <table className="w-full min-w-[420px] text-left text-sm">
                      <caption className="sr-only">Assessment scores by date</caption>
                      <thead>
                        <tr className="border-b border-border">
                          {["Date", "Assessment", "Score", "Outcome"].map((h) => (
                            <th key={h} scope="col" className="eyebrow py-2 pr-4 font-bold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...a.results].reverse().map((r) => (
                          <tr key={r.id} className="border-b border-border last:border-0">
                            <td className="tnum py-2 pr-4 whitespace-nowrap text-muted-foreground">{formatDateTime(r.createdAt)}</td>
                            <td className="py-2 pr-4">
                              <Link href={`/assessments/${r.attemptId}/results`} className="font-semibold text-primary underline underline-offset-4">
                                {stageName(r.stageKey, r.practiceCompetency)}
                              </Link>
                            </td>
                            <td className="tnum py-2 pr-4 font-semibold">{num(r.score)}%</td>
                            <td className="py-2 text-muted-foreground">{r.stageKey === "practice" ? "Practice" : r.passed ? "Passed" : "Not passed"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            )}
          </CardContent>
        </Card>

        {/* Competencies */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Performance by competency</CardTitle>
            <CardDescription>Marks earned as a share of marks available, across the attempts in this view. The dashed line marks 70%.</CardDescription>
          </CardHeader>
          <CardContent>
            {competencyBars.length === 0 ? (
              <EmptyChart>{state.category && !noResults ? `No ${state.category === "tool" ? "tool" : "skill"} competencies were tested in this view.` : "No competency results in this view."}</EmptyChart>
            ) : (
              <CompetencyBarsChart data={competencyBars} />
            )}
          </CardContent>
        </Card>

        {/* Strongest / weakest */}
        <Card>
          <CardHeader>
            <CardTitle>Strongest and weakest topics</CardTitle>
            <CardDescription>Ranked by average score in this view.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.competencies.length === 0 ? (
              <EmptyChart>Topics are ranked once competencies have been tested.</EmptyChart>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2">
                {[
                  { title: "Strongest", items: strongest, tone: "success" as const },
                  { title: "Weakest", items: weakest, tone: "warning" as const },
                ].map((g) => (
                  <section key={g.title} aria-label={`${g.title} topics`}>
                    <h3 className="eyebrow mb-3">{g.title}</h3>
                    {g.items.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Needs more than three tested competencies to separate weakest from strongest.</p>
                    ) : (
                      <ol className="space-y-3">
                        {g.items.map((c) => (
                          <li key={c.name}>
                            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                              <span className="min-w-0 truncate font-semibold">{c.name}</span>
                              <span className="tnum shrink-0 font-bold">{num(c.percent)}%</span>
                            </div>
                            <Progress value={c.percent} tone={g.tone} label={`${c.name} average score`} />
                            {g.title === "Weakest" && (
                              <Link href={`/dashboard/practice?competency=${encodeURIComponent(c.name)}`} className="mt-1.5 inline-block text-xs font-semibold text-primary underline underline-offset-4">
                                Practise this
                              </Link>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Difficulty */}
        <Card>
          <CardHeader>
            <CardTitle>Difficulty progression</CardTitle>
            <CardDescription>The difficulty target set for each attempt (1 easiest, 5 hardest). It rises as your results improve and never drops below a stage’s base level.</CardDescription>
          </CardHeader>
          <CardContent>{difficultyPoints.length >= 2 ? <DifficultyChart points={difficultyPoints} /> : difficultyPoints.length === 1 ? <EmptyChart>One attempt in this view, at difficulty <span className="tnum font-semibold text-foreground">{difficultyPoints[0].difficulty} / 5</span>. Progression needs at least two.</EmptyChart> : <EmptyChart>No attempts in this view.</EmptyChart>}</CardContent>
        </Card>

        {/* Improvements */}
        <Card>
          <CardHeader>
            <CardTitle>Improvement between attempts</CardTitle>
            <CardDescription>
              Change in score between consecutive attempts at the same stage or practice topic.
              {netImprovement !== null && (
                <>
                  {" "}
                  Net change: <span className="tnum font-semibold text-foreground">{netImprovement > 0 ? "+" : ""}{netImprovement} points</span>.
                </>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {improvements.length === 0 ? (
              <EmptyChart>Appears after you attempt the same stage or practice topic more than once.</EmptyChart>
            ) : (
              <div className="max-h-80 overflow-auto">
                <table className="w-full min-w-[380px] text-left text-sm">
                  <caption className="sr-only">Score change between consecutive attempts</caption>
                  <thead>
                    <tr className="border-b border-border">
                      {["Assessment", "Date", "From", "To", "Change"].map((h, i) => (
                        <th key={h} scope="col" className={cn("eyebrow py-2 pr-3 font-bold", i >= 2 && "text-right")}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {improvements.map((i, idx) => {
                      const Icon = i.delta > 0 ? ArrowUpRight : i.delta < 0 ? ArrowDownRight : Minus;
                      return (
                        <tr key={idx} className="border-b border-border last:border-0">
                          <th scope="row" className="py-2.5 pr-3 font-semibold">
                            {STAGE_LABEL[i.stageKey] ?? i.stageKey}
                          </th>
                          <td className="tnum py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{formatDate(i.at)}</td>
                          <td className="tnum py-2.5 pr-3 text-right text-muted-foreground">{num(i.from)}%</td>
                          <td className="tnum py-2.5 pr-3 text-right">{num(i.to)}%</td>
                          <td className={cn("tnum py-2.5 pr-3 text-right font-bold whitespace-nowrap", i.delta > 0 ? "text-success" : i.delta < 0 ? "text-destructive" : "text-muted-foreground")}>
                            <Icon className="mr-0.5 inline size-3.5" aria-hidden />
                            {i.delta > 0 ? "+" : ""}
                            {i.delta} pts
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

        {/* Roadmap */}
        <Card>
          <CardHeader>
            <CardTitle>Learning roadmap completion</CardTitle>
            <CardDescription>Your active roadmaps, all time. Not affected by the filters above.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.roadmap.total === 0 ? (
              <EmptyChart>
                You do not have an active roadmap with tasks yet.{" "}
                <Link href="/dashboard/roadmap" className="font-semibold text-primary underline">
                  Build your roadmap
                </Link>
              </EmptyChart>
            ) : (
              <>
                <p className="tnum font-serif text-4xl font-medium tracking-tight">{a.roadmap.percent}%</p>
                <Progress value={a.roadmap.percent} tone="success" label="Roadmap tasks completed" className="mt-3 h-2" />
                <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border bg-border text-sm">
                  {[
                    { k: "Done", v: a.roadmap.done },
                    { k: "To do", v: a.roadmap.todo },
                    { k: "Skipped", v: a.roadmap.skipped },
                  ].map((m) => (
                    <div key={m.k} className="bg-card p-3">
                      <dt className="eyebrow">{m.k}</dt>
                      <dd className="tnum mt-1 font-semibold">{m.v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">Skipped tasks cover skills you have since demonstrated; they are left out of the percentage.</p>
              </>
            )}
          </CardContent>
        </Card>

        {/* Stage timeline */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Stage completion timeline</CardTitle>
            <CardDescription>The first time each stage was passed within this view.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.stageTimeline.length === 0 ? (
              <EmptyChart>{state.kind === "practice" ? "Stage completions are hidden while the view is limited to practice sets." : "No stage has been passed in this view yet."}</EmptyChart>
            ) : (
              <ol className="relative ml-2 space-y-5 border-l border-border pl-6">
                {a.stageTimeline.map((s) => (
                  <li key={s.stageKey} className="relative">
                    <span className="absolute top-1.5 -left-[29px] size-2.5 rounded-full border-2 border-card bg-success ring-1 ring-success/40" aria-hidden />
                    <p className="tnum eyebrow">{formatDate(s.at)}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {STAGE_LABEL[s.stageKey] ?? s.stageKey}
                      <Badge tone="success" className="tnum">
                        Passed · {num(s.score)}%
                      </Badge>
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
