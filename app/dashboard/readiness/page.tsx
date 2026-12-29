import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, CircleDashed, Download, Lock, ShieldAlert, TrendingUp, X } from "lucide-react";
import { CATEGORY_LABEL, CATEGORY_TONE, DISCLAIMER, num } from "@/components/assessments/shared";
import { ReadinessHistoryChart, type ReadinessPoint } from "@/components/charts/readiness-history-chart";
import { NoTargetState } from "@/components/no-target";
import { NarrativeButton } from "@/components/readiness/narrative-button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { CLASSIFICATIONS, classify, STAGE_TO_COMPONENT } from "@/lib/scoring/readiness";
import { getPathwayView } from "@/lib/services/assessments";
import { computeReadinessFor, getLatestNarrativeReport, getReadinessHistory, getSkillMatrix } from "@/lib/services/readiness";
import { getActiveTarget } from "@/lib/services/targets";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Readiness Report" };

const BAND_RANGE = ["90–100", "80–89", "70–79", "50–69", "Below 50"];
const BAND_BAR: Record<string, string> = { gold: "bg-gold", success: "bg-success", neutral: "bg-sage", warning: "bg-warning", danger: "bg-destructive" };

export default async function ReadinessPage() {
  const user = await requireOnboardedUser();
  const target = await getActiveTarget(user.id);
  if (!target) {
    return (
      <>
        <PageHeader eyebrow="Readiness report" title="Job readiness" description="An explainable estimate of how ready you are for one specific role." />
        <NoTargetState purpose="Readiness is always measured against a specific role." />
      </>
    );
  }

  // Ensures the pathway exists and is in sync before anything is computed from it.
  await getPathwayView(user.id, target.id);
  const [readiness, matrix, narrativeRow, history] = await Promise.all([
    computeReadinessFor(user.id, target.id),
    getSkillMatrix(user.id, target.id),
    getLatestNarrativeReport(user.id, target.id),
    getReadinessHistory(user.id, [target.id]),
  ]);
  if (!readiness) {
    return (
      <>
        <PageHeader eyebrow="Readiness report" title="Job readiness" />
        <NoTargetState purpose="Your active target role could not be loaded." />
      </>
    );
  }

  const r = readiness.result;
  const final = r.overallScore;
  const band = final !== null ? classify(final) : null;
  const pending = r.components.filter((c) => c.score === null);
  const nothingYet = r.completedWeight === 0;
  const zeroWeightStages = readiness.stages.filter((s) => !r.components.some((c) => STAGE_TO_COMPONENT[s.key] === c.key));
  const unattempted = readiness.stages.filter((s) => (s.key === "profile_review" ? !s.passed : s.attemptsCount === 0));

  const rows = matrix?.rows ?? [];
  const assessedRows = rows.filter((x) => x.assessed !== null);
  const essentialGaps = rows.filter((x) => x.essential && (x.category === "priority" || x.category === "developing"));
  const essentialUnassessed = rows.filter((x) => x.essential && x.category === "not_assessed");

  const points: ReadinessPoint[] = history
    .map((h) => ({ h, score: h.overallScore ?? h.provisionalScore }))
    .filter((x): x is { h: (typeof history)[number]; score: number } => x.score !== null)
    .map(({ h, score }) => ({ id: h.id, label: formatDateTime(h.createdAt), short: formatDate(h.createdAt, { day: "numeric", month: "short" }), score, final: h.overallScore !== null }));
  const change = points.length >= 2 ? Math.round((points[points.length - 1].score - points[0].score) * 10) / 10 : null;

  const narrative = narrativeRow?.narrative ?? null;
  const narrativeStale = narrativeRow && history.length > 0 && history[history.length - 1].createdAt.getTime() > narrativeRow.createdAt.getTime();

  return (
    <>
      <PageHeader
        eyebrow="Readiness report"
        title={`Readiness for ${target.title}`}
        description="Built only from your confirmed CV match and your own assessment results. Every number on this page can be traced to an attempt."
        actions={
          <Button asChild variant="outline">
            <a href="/api/export/report?type=readiness" download>
              <Download aria-hidden /> Export PDF
            </a>
          </Button>
        }
      />

      {/* Overall */}
      <Card className="mb-6 overflow-hidden">
        <div className="grid gap-px bg-border lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="bg-card p-6 sm:p-8">
            {final !== null && band ? (
              <>
                <p className="eyebrow">Overall readiness score</p>
                <p className="tnum mt-2 font-serif text-7xl font-medium tracking-tight">
                  {num(final)}
                  <span className="text-3xl text-muted-foreground">%</span>
                </p>
                <Badge tone={band.tone} className="mt-4 text-xs">
                  {band.label}
                </Badge>
                <p className="mt-4 text-sm text-muted-foreground">Final score: every stage has a completed, graded attempt.</p>
              </>
            ) : r.provisionalScore !== null ? (
              <>
                <p className="eyebrow">Provisional readiness score</p>
                <p className="tnum mt-2 font-serif text-7xl font-medium tracking-tight text-muted-foreground">
                  {num(r.provisionalScore)}
                  <span className="text-3xl">%</span>
                </p>
                <Badge tone="neutral" className="mt-4 text-xs">
                  Final score pending
                </Badge>
                <p className="mt-4 text-sm text-muted-foreground">
                  Calculated from the <span className="tnum font-semibold text-foreground">{r.completedWeight}%</span> of the weighting you have completed so far. It is not classified until every stage is complete.
                </p>
              </>
            ) : (
              <>
                <p className="eyebrow">Overall readiness score</p>
                <p className="mt-2 font-serif text-5xl font-medium tracking-tight text-muted-foreground">Pending</p>
                <p className="mt-4 text-sm text-muted-foreground">No component has been completed yet, so there is nothing to score. Nothing is assumed or estimated in the meantime.</p>
              </>
            )}
          </div>
          <div className="bg-card p-6 sm:p-8">
            {final !== null ? (
              <>
                <p className="eyebrow">What this means</p>
                <p className="mt-3 text-[15px] leading-relaxed">
                  Across all weighted components you scored <span className="tnum font-semibold">{num(final)}%</span>, which places you in the <span className="font-semibold">{band?.label}</span> band for {target.title}.
                </p>
                <p className="mt-3 text-sm text-muted-foreground">Retaking a stage can raise this score: the best completed attempt per stage is the one that counts.</p>
              </>
            ) : (
              <>
                <p className="eyebrow">Still pending</p>
                <ul className="mt-3 space-y-2 text-sm">
                  {pending.map((c) => (
                    <li key={c.key} className="flex items-center justify-between gap-3 border-b border-border pb-2 last:border-0">
                      <span className="flex items-center gap-2">
                        <CircleDashed className="size-4 text-muted-foreground" aria-hidden /> {c.label}
                      </span>
                      <span className="tnum text-muted-foreground">{c.weight}% of score</span>
                    </li>
                  ))}
                  {zeroWeightStages
                    .filter((s) => unattempted.includes(s))
                    .map((s) => (
                      <li key={s.key} className="flex items-center justify-between gap-3 border-b border-border pb-2 last:border-0">
                        <span className="flex items-center gap-2">
                          <CircleDashed className="size-4 text-muted-foreground" aria-hidden /> {s.title}
                        </span>
                        <span className="text-muted-foreground">Required to finalise</span>
                      </li>
                    ))}
                </ul>
                <Button asChild className="mt-5">
                  <Link href="/dashboard/assessments">
                    Continue the pathway <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Classification scale */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Classification scale</CardTitle>
          <CardDescription>{final !== null ? "Your final score is marked on the scale." : "Your position is marked only once a final score exists."}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative pt-6" aria-hidden>
            {final !== null && (
              <div className="absolute top-0 -translate-x-1/2 text-center" style={{ left: `${Math.min(98, Math.max(2, final))}%` }}>
                <span className="tnum block text-xs font-bold">{num(final)}%</span>
                <span className="mx-auto block h-3 w-0.5 bg-foreground" />
              </div>
            )}
            <div className="flex h-2.5 overflow-hidden rounded-full">
              {[...CLASSIFICATIONS].reverse().map((c, i, all) => {
                const upper = i === all.length - 1 ? 100 : all[i + 1].min;
                return <div key={c.label} className={cn(BAND_BAR[c.tone], "border-r-2 border-card last:border-0", final === null && "opacity-45")} style={{ width: `${upper - c.min}%` }} />;
              })}
            </div>
          </div>
          <ol className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {CLASSIFICATIONS.map((c, i) => {
              const mine = band?.label === c.label;
              return (
                <li key={c.label} className={cn("rounded-md border p-3", mine ? "border-primary bg-accent" : "border-border")} aria-current={mine ? "true" : undefined}>
                  <p className="flex items-center gap-2">
                    <span className={cn("size-2.5 shrink-0 rounded-full", BAND_BAR[c.tone])} aria-hidden />
                    <span className="tnum text-xs font-bold text-muted-foreground">{BAND_RANGE[i] ?? `${c.min}+`}</span>
                  </p>
                  <p className="mt-1.5 text-sm leading-snug font-semibold">{c.label}</p>
                  {mine && <p className="mt-1 text-xs font-semibold text-primary">Your classification</p>}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      {/* Components */}
      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Score components</CardTitle>
            <CardDescription>Contribution is the number of points each component adds to the overall score.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <caption className="sr-only">Readiness score components with weight, score and contribution</caption>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="eyebrow py-2.5 pr-4 font-bold">
                      Component
                    </th>
                    <th scope="col" className="eyebrow py-2.5 pr-4 text-right font-bold">
                      Weight
                    </th>
                    <th scope="col" className="eyebrow py-2.5 pr-4 text-right font-bold">
                      Score
                    </th>
                    <th scope="col" className="eyebrow py-2.5 text-right font-bold">
                      Contribution
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r.components.map((c) => (
                    <tr key={c.key} className="border-b border-border">
                      <th scope="row" className="py-3 pr-4 font-semibold">
                        {c.label}
                        {c.score !== null && <Progress value={c.score} label={`${c.label} score`} className="mt-2 max-w-48" />}
                      </th>
                      <td className="tnum py-3 pr-4 text-right align-top text-muted-foreground">{c.weight}%</td>
                      <td className="tnum py-3 pr-4 text-right align-top font-semibold">{c.score === null ? <Badge tone="neutral">Pending</Badge> : `${num(c.score)}%`}</td>
                      <td className="tnum py-3 text-right align-top">{c.score === null || r.totalWeight === 0 ? <span className="text-muted-foreground">Pending</span> : `${num((c.weight * c.score) / r.totalWeight)} pts`}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className="pt-3 pr-4 font-bold">
                      {final !== null ? "Overall" : "Completed so far"}
                    </th>
                    <td className="tnum pt-3 pr-4 text-right text-muted-foreground">{final !== null ? `${r.totalWeight}%` : `${r.completedWeight}% of ${r.totalWeight}%`}</td>
                    <td className="tnum pt-3 pr-4 text-right font-bold">{final !== null ? `${num(final)}%` : r.provisionalScore !== null ? `${num(r.provisionalScore)}% provisional` : "Pending"}</td>
                    <td className="tnum pt-3 text-right font-bold">{final !== null ? `${num(final)} pts` : "—"}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>How this score is calculated</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm text-muted-foreground">
              <li>
                <span className="font-semibold text-foreground">Weighted average.</span> Each component’s score is multiplied by its weight ({r.components.map((c) => `${c.label} ${c.weight}%`).join(", ")}) and the results are added together.
              </li>
              <li>
                <span className="font-semibold text-foreground">Best completed attempt.</span> For each assessment stage, your highest graded attempt is the one that counts. CV relevance is your CV-to-role match score once your profile is confirmed.
              </li>
              <li>
                <span className="font-semibold text-foreground">Pending is never zero.</span> A component you have not completed is left out of the calculation rather than counted as 0%. Until then you see a provisional score over the completed weighting only.
              </li>
              <li>
                <span className="font-semibold text-foreground">Final only when complete.</span> The final score and its classification appear once every stage, including the final readiness assessment, has a graded attempt.
              </li>
            </ol>
          </CardContent>
        </Card>
      </div>

      {/* Stages */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Stages</CardTitle>
          <CardDescription>
            <span className="tnum">{readiness.stages.filter((s) => s.passed).length}</span> passed, <span className="tnum">{readiness.stages.filter((s) => !s.passed && s.attemptsCount > 0).length}</span> attempted but not yet passed,{" "}
            <span className="tnum">{readiness.stages.filter((s) => !s.passed && s.attemptsCount === 0).length}</span> not attempted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {readiness.stages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No stages are configured for this pathway.</p>
          ) : (
            <ul className="divide-y divide-border">
              {readiness.stages.map((s) => {
                const state = s.passed
                  ? { label: "Passed", tone: "success" as const, icon: Check }
                  : s.attemptsCount > 0
                    ? { label: "Not passed yet", tone: "warning" as const, icon: X }
                    : s.status === "locked"
                      ? { label: "Locked", tone: "neutral" as const, icon: Lock }
                      : { label: "Not attempted", tone: "neutral" as const, icon: CircleDashed };
                const Icon = state.icon;
                return (
                  <li key={s.key} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="tnum w-6 shrink-0 font-serif text-base text-muted-foreground">{String(s.position).padStart(2, "0")}</span>
                      <span className="font-semibold">{s.title}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      {s.key !== "profile_review" && (
                        <span className="tnum text-muted-foreground">
                          {s.attemptsCount > 0 && s.bestScore !== null ? `Best ${num(s.bestScore)}%` : "No score"} · pass mark {s.passingScore}% · {s.attemptsCount} attempt{s.attemptsCount === 1 ? "" : "s"}
                        </span>
                      )}
                      <Badge tone={state.tone}>
                        <Icon className="size-3" aria-hidden /> {state.label}
                      </Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Competencies + essential gaps */}
      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Competency scores</CardTitle>
            <CardDescription>Measured from your three most recent attempts that tested each competency. The marker shows the level the role requires.</CardDescription>
          </CardHeader>
          <CardContent>
            {assessedRows.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                No competency has been assessed yet. Complete a stage or a <Link href="/dashboard/practice" className="font-semibold text-primary underline">practice set</Link> to see measured levels here.
              </p>
            ) : (
              <ul className="space-y-4">
                {assessedRows.map((x) => (
                  <li key={x.requirementId}>
                    <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                      <span className="font-semibold">
                        {x.name}
                        {x.essential && <span className="ml-1.5 text-xs font-bold text-gold">Essential</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="tnum text-muted-foreground">
                          <span className="font-semibold text-foreground">{num(x.assessed as number)}%</span> of {x.requiredProficiency}% required
                        </span>
                        <Badge tone={CATEGORY_TONE[x.category]}>{CATEGORY_LABEL[x.category]}</Badge>
                      </span>
                    </div>
                    <div className="relative">
                      <Progress value={x.assessed as number} tone={x.category === "strength" ? "success" : x.category === "developing" ? "warning" : "danger"} label={`${x.name} assessed level`} />
                      <span className="absolute -top-1 h-3.5 w-0.5 bg-foreground" style={{ left: `${x.requiredProficiency}%` }} aria-hidden />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {rows.length > assessedRows.length && (
              <p className="mt-4 text-xs text-muted-foreground">
                {rows.length - assessedRows.length} competenc{rows.length - assessedRows.length === 1 ? "y has" : "ies have"} not been assessed yet and {rows.length - assessedRows.length === 1 ? "is" : "are"} not shown.{" "}
                <Link href="/dashboard/skill-gaps" className="font-semibold text-primary underline">
                  Open the full skill matrix
                </Link>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Essential skill gaps</CardTitle>
            <CardDescription>Essential skills measured below the level the role requires.</CardDescription>
          </CardHeader>
          <CardContent>
            {essentialGaps.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {assessedRows.length === 0
                  ? "Nothing has been assessed yet, so no gaps can be reported."
                  : essentialUnassessed.length > 0
                    ? "No gaps among the essential skills assessed so far."
                    : "No essential skill is currently measured below its required level."}
              </p>
            ) : (
              <ul className="space-y-3">
                {essentialGaps.map((x) => (
                  <li key={x.requirementId} className="rounded-md border border-border p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex items-center gap-2 font-semibold">
                        <ShieldAlert className={cn("size-4 shrink-0", x.category === "priority" ? "text-destructive" : "text-warning")} aria-hidden />
                        {x.name}
                      </span>
                      <span className="tnum shrink-0 font-bold">−{num(x.gap ?? 0)} pts</span>
                    </div>
                    <p className="tnum mt-1 text-xs text-muted-foreground">
                      Measured {num(x.assessed as number)}%, required {x.requiredProficiency}%.
                    </p>
                    <Link href={`/dashboard/practice?competency=${encodeURIComponent(x.name)}`} className="mt-2 inline-block text-xs font-semibold text-primary underline underline-offset-4">
                      Practise {x.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {essentialUnassessed.length > 0 && (
              <p className="mt-4 text-xs text-muted-foreground">
                Not yet assessed: {essentialUnassessed.map((x) => x.name).join(", ")}.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* History */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Score improvement history</CardTitle>
          <CardDescription>
            A snapshot is recorded after every graded attempt.
            {change !== null && (
              <>
                {" "}
                Change since your first snapshot: <span className="tnum font-semibold text-foreground">{change > 0 ? "+" : ""}{change} points</span>.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {points.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No history yet"
              description="Your readiness is recorded each time an assessment is graded. Complete your first stage to start the trend line."
              action={
                <Button asChild>
                  <Link href="/dashboard/assessments">Open assessments</Link>
                </Button>
              }
              className="py-10"
            />
          ) : (
            <>
              {points.length === 1 ? (
                <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  One snapshot so far: <span className="tnum font-semibold text-foreground">{points[0].score}%</span> ({points[0].final ? "final" : "provisional"}) on {points[0].label}. A trend line appears after your next graded attempt.
                </p>
              ) : (
                <ReadinessHistoryChart points={points} />
              )}
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-semibold text-primary">View as table</summary>
                <div className="mt-3 max-h-64 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Readiness score snapshots</caption>
                    <thead>
                      <tr className="border-b border-border">
                        <th scope="col" className="eyebrow py-2 pr-4 font-bold">
                          Date
                        </th>
                        <th scope="col" className="eyebrow py-2 pr-4 font-bold">
                          Score
                        </th>
                        <th scope="col" className="eyebrow py-2 font-bold">
                          Type
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...points].reverse().map((p) => (
                        <tr key={p.id} className="border-b border-border last:border-0">
                          <td className="tnum py-2 pr-4 text-muted-foreground">{p.label}</td>
                          <td className="tnum py-2 pr-4 font-semibold">{p.score}%</td>
                          <td className="py-2 text-muted-foreground">{p.final ? "Final" : "Provisional"}</td>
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

      {/* Narrative */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Report narrative</CardTitle>
          <CardDescription>{narrativeRow ? `Written by AI from your scores on ${formatDateTime(narrativeRow.createdAt)}.` : "A written summary of your results, produced by AI from the scores on this page."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {narrative ? (
            <>
              {narrativeStale && (
                <Alert tone="info" title="New results since this was written">
                  You have graded attempts that are newer than this narrative. Refresh it to reflect your latest scores.
                </Alert>
              )}
              <div>
                <h3 className="font-serif text-2xl leading-snug font-medium tracking-tight">{narrative.headline}</h3>
                <p className="mt-3 max-w-3xl text-[15px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{narrative.summary}</p>
              </div>
              <div className="grid gap-6 md:grid-cols-3">
                {[
                  { title: "Strengths", items: narrative.strengths, dot: "bg-success" },
                  { title: "Risks", items: narrative.risks, dot: "bg-warning" },
                  { title: "Recommended next steps", items: narrative.nextSteps, dot: "bg-gold" },
                ].map((g) => (
                  <section key={g.title} aria-label={g.title}>
                    <h4 className="eyebrow mb-3">{g.title}</h4>
                    {g.items.length === 0 ? (
                      <p className="text-sm text-muted-foreground">None identified.</p>
                    ) : (
                      <ul className="space-y-2.5 text-sm">
                        {g.items.map((it, i) => (
                          <li key={i} className="flex gap-2.5">
                            <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", g.dot)} aria-hidden />
                            <span>{it}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No narrative has been written yet. It is generated on request, from your real scores only, and is never pre-filled.</p>
          )}
          <NarrativeButton hasNarrative={Boolean(narrative)} disabledReason={nothingYet ? "Complete at least one stage before generating a narrative." : null} />
        </CardContent>
      </Card>

      <Alert tone="info" title="Educational estimate">
        {DISCLAIMER}
      </Alert>
    </>
  );
}
