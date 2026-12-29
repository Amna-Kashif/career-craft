import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, ClipboardCheck, Dumbbell, FileText, History, Megaphone, Radar, Target } from "lucide-react";
import { TrendChart, WeeklyChart } from "@/components/charts/overview-charts";
import { CompetencyList, GetStarted, HistoryTable, ReadinessRing, StageStrip, TopicList, type ChecklistStep } from "@/components/dashboard/overview/widgets";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, Progress } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { classify } from "@/lib/scoring/readiness";
import { getOverview } from "@/lib/services/dashboard";
import { cn, formatDate, relativeTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview" };

function greeting() {
  // Server time zone; kept deliberately coarse.
  const h = new Date().getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function ScoreLine({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">
          {label}
          {note && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{note}</span>}
        </span>
        <span className="tnum text-muted-foreground">{Math.round(value)}</span>
      </div>
      <Progress value={value} label={label} className="mt-1.5" />
    </div>
  );
}

export default async function OverviewPage() {
  const user = await requireOnboardedUser();
  const o = await getOverview(user.id);
  const firstName = user.name.trim().split(/\s+/)[0] || "there";

  const foundation = o.pathway.find((s) => s.key === "foundation");
  const steps: ChecklistStep[] = [
    { title: "Upload your CV", body: "PDF or DOCX, up to 5 MB. Contact details are removed before analysis.", done: o.hasCv, href: "/dashboard/cvs", cta: "Upload CV" },
    { title: "Confirm your profile", body: "Review what was extracted and correct anything that is wrong.", done: Boolean(o.profile.confirmedProfile), href: o.next.href.includes("/review/") ? o.next.href : "/dashboard/cvs", cta: "Review profile" },
    { title: "Choose a target role", body: "Pick from the role library or paste a job description.", done: Boolean(o.target), href: "/dashboard/targets", cta: "Choose role" },
    { title: "Start the Foundation assessment", body: "Questions are generated for you and are new on every attempt.", done: Boolean(foundation && (foundation.attemptsCount > 0 || foundation.openAttempt)), href: "/dashboard/assessments", cta: "Open assessments" },
  ];
  const onboarding = steps.some((s) => !s.done);

  const result = o.readiness?.result ?? null;
  const final = result?.overallScore ?? null;
  const provisional = result?.provisionalScore ?? null;
  const pending = result?.components.filter((c) => c.status === "pending") ?? [];
  const cls = final !== null ? classify(final) : null;

  const stageTitle = new Map(o.pathway.map((s) => [s.key as string, s.title]));
  const trend = o.trend.map((t) => ({ label: formatDate(t.createdAt, { day: "numeric", month: "short" }), score: t.score, stage: t.stageKey === "practice" ? "Practice" : (stageTitle.get(t.stageKey) ?? t.stageKey), passed: t.passed }));
  const weekly = o.weekly.map((w) => ({ label: formatDate(w.week, { day: "numeric", month: "short" }), minutes: w.minutes, tasks: w.tasks }));

  return (
    <>
      <PageHeader eyebrow="Overview" title={`${greeting()}, ${firstName}`} description={o.target ? `You are working towards ${o.target.title}. Here is where things stand.` : "Build skills. Prove readiness. Get hired."} />

      {o.announcements.length > 0 && (
        <div className="mb-6 space-y-2">
          {o.announcements.map((a) => (
            <div key={a.id} className="flex gap-3 rounded-md border border-gold/40 bg-gold-soft p-4 text-sm">
              <Megaphone className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold">{a.title}</p>
                <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{a.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-6">
        {/* Recommended next action */}
        <section aria-labelledby="next-action" className="rounded-lg bg-primary p-6 text-primary-foreground shadow-soft sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-[0.16em] uppercase opacity-70">Recommended next action</p>
              <h2 id="next-action" className="display mt-2 text-2xl sm:text-3xl">
                {o.next.title}
              </h2>
              <p className="mt-2 max-w-2xl text-sm opacity-85 sm:text-[15px]">{o.next.body}</p>
            </div>
            <Link href={o.next.href} className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-md bg-background px-6 text-[15px] font-semibold text-foreground hover:bg-background/90">
              {o.next.cta}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>

        {onboarding && <GetStarted steps={steps} />}

        {o.hasCv && (
          <>
            <div className="grid gap-6 lg:grid-cols-3">
              {/* Readiness */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <p className="eyebrow">Overall readiness</p>
                  <CardTitle className="font-serif text-xl font-medium">{o.target ? o.target.title : "No target role yet"}</CardTitle>
                </CardHeader>
                <CardContent>
                  {!o.target ? (
                    <EmptyState icon={Target} title="Choose a target role" description="Readiness is always measured against a specific role. Pick one to begin." action={<Button asChild><Link href="/dashboard/targets">Choose role</Link></Button>} className="py-8" />
                  ) : (
                    <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                      <ReadinessRing value={final ?? provisional} provisional={final === null} />
                      <div className="min-w-0 flex-1">
                        {final !== null && cls ? (
                          <>
                            <Badge tone={cls.tone}>{cls.label}</Badge>
                            <p className="mt-3 text-sm text-muted-foreground">Final score across every weighted component. It describes measured preparation for this role; it is not a guarantee of employment.</p>
                          </>
                        ) : provisional !== null ? (
                          <>
                            <Badge tone="neutral">Provisional</Badge>
                            <p className="mt-3 text-sm text-muted-foreground">
                              Based only on what has been measured so far. <span className="tnum font-semibold text-foreground">{pending.length}</span> component{pending.length === 1 ? " is" : "s are"} still pending{pending.length > 0 ? `: ${pending.map((p) => p.label).join(", ")}` : ""}. Pending components are left out, not counted as zero.
                            </p>
                          </>
                        ) : (
                          <>
                            <Badge tone="neutral">Not measured yet</Badge>
                            <p className="mt-3 text-sm text-muted-foreground">No readiness component has been completed yet. Your score appears once your CV has been compared with the role or you finish an assessment stage.</p>
                          </>
                        )}
                        <Link href="/dashboard/readiness" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                          Open readiness report <ArrowRight className="size-3.5" aria-hidden />
                        </Link>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* CV analysis */}
              <Card>
                <CardHeader>
                  <p className="eyebrow">CV analysis</p>
                  <CardTitle className="truncate font-serif text-xl font-medium">{o.activeCv?.name ?? "No active CV"}</CardTitle>
                </CardHeader>
                <CardContent>
                  {o.analysis ? (
                    <div className="space-y-4">
                      <ScoreLine label="CV quality" value={o.analysis.qualityScore} />
                      <ScoreLine label="ATS compatibility" note="estimate" value={o.analysis.atsScore} />
                      {o.analysis.targetTitle ? <ScoreLine label="Role relevance" value={o.analysis.relevanceScore} /> : <p className="text-xs text-muted-foreground">Role relevance appears once a target role is selected and the CV is re-analysed.</p>}
                      <p className="text-xs text-muted-foreground">
                        Analysed {formatDate(o.analysis.createdAt)}
                        {o.analysis.targetTitle ? ` against ${o.analysis.targetTitle}` : ""}. These describe the document, not your proven ability.
                      </p>
                      {o.activeCv && (
                        <Link href={`/dashboard/cvs/${o.activeCv.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                          Full CV report <ArrowRight className="size-3.5" aria-hidden />
                        </Link>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 text-sm text-muted-foreground">
                      <FileText className="size-5 text-primary" aria-hidden />
                      <p>{o.activeCv ? "This CV has not been analysed yet. Analysis runs after you confirm the extracted profile." : "Confirm the profile extracted from your CV to make it active and have it analysed."}</p>
                      <Button asChild variant="outline" size="sm">
                        <Link href={o.activeCv ? `/dashboard/cvs/${o.activeCv.id}` : "/dashboard/cvs"}>Open My CVs</Link>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Pathway */}
            <Card>
              <CardHeader className="sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="eyebrow">Assessment pathway</p>
                  <CardTitle className="font-serif text-xl font-medium">{o.current ? `Stage ${o.current.position}: ${o.current.title}` : o.pathway.length > 0 ? "All stages completed" : "Not started"}</CardTitle>
                </div>
                <p className="tnum text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">{o.completedAssessments}</span> completed assessment{o.completedAssessments === 1 ? "" : "s"}
                </p>
              </CardHeader>
              <CardContent>
                {o.pathway.length > 0 ? (
                  <>
                    <StageStrip stages={o.pathway} />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted-foreground">Stages unlock in order. Each attempt uses newly generated questions.</p>
                      <Button asChild variant="outline" size="sm">
                        <Link href="/dashboard/assessments">Open assessments</Link>
                      </Button>
                    </div>
                  </>
                ) : (
                  <EmptyState icon={ClipboardCheck} title="Your pathway starts with a target role" description="Once you choose a role, six assessment stages are built around its requirements." action={<Button asChild><Link href="/dashboard/targets">Choose role</Link></Button>} className="py-8" />
                )}
              </CardContent>
            </Card>

            {/* Competencies */}
            <div className="grid gap-6 lg:grid-cols-2">
              {(["strong", "weak"] as const).map((kind) => {
                const rows = kind === "strong" ? o.strongest : o.weakest;
                return (
                  <Card key={kind}>
                    <CardHeader>
                      <p className="eyebrow">{kind === "strong" ? "Strongest competencies" : "Competencies to develop"}</p>
                      <CardDescription>From graded assessment answers only.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {rows.length > 0 ? (
                        <>
                          <CompetencyList rows={rows} tone={kind} />
                          {kind === "weak" && (
                            <Link href="/dashboard/skill-gaps" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                              Skill gap analysis <ArrowRight className="size-3.5" aria-hidden />
                            </Link>
                          )}
                        </>
                      ) : (
                        <div className="flex items-start gap-3 rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                          <Radar className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                          <p>Nothing measured yet. Competencies appear here after your first graded assessment — a CV alone is not treated as evidence of skill.</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Topics and practice, from the question bank */}
            <div className="grid gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <p className="eyebrow">Weakest topics</p>
                  <CardDescription>Topics below 70% with at least 3 answered questions.</CardDescription>
                </CardHeader>
                <CardContent>
                  {o.topics.weak.length > 0 ? (
                    <TopicList rows={o.topics.weak} tone="weak" />
                  ) : o.topics.tracked === 0 ? (
                    <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">No topics tracked yet. Topics appear here after you complete an assessment or a practice set.</p>
                  ) : (
                    <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">No weak topics right now. Topics need at least 3 answered questions to be rated.</p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <p className="eyebrow">Strongest topics</p>
                  <CardDescription>Topics at 80% or above with at least 3 answered questions.</CardDescription>
                </CardHeader>
                <CardContent>
                  {o.topics.strong.length > 0 ? (
                    <TopicList rows={o.topics.strong} tone="strong" />
                  ) : (
                    <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                      {o.topics.tracked === 0 ? "No topics tracked yet. Topics appear here after you complete an assessment or a practice set." : "No topic has reached 80% over at least 3 questions yet."}
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <p className="eyebrow">Practice activity</p>
                  <CardDescription>Separate from stage progress and readiness.</CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-2 gap-4">
                    <div>
                      <dt className="eyebrow">Sets, last 30 days</dt>
                      <dd className="tnum mt-1 font-serif text-3xl font-medium tracking-tight">{o.practice.sets30d}</dd>
                    </div>
                    <div>
                      <dt className="eyebrow">Questions practised</dt>
                      <dd className="tnum mt-1 font-serif text-3xl font-medium tracking-tight">{o.practice.questionsTotal}</dd>
                    </div>
                  </dl>
                  {o.practice.recent.length > 0 ? (
                    <ul className="mt-4 divide-y divide-border border-t border-border">
                      {o.practice.recent.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <span className="min-w-0 truncate">{a.practiceCompetency ?? "Practice"}</span>
                          <Link href={a.status === "graded" ? `/assessments/${a.id}/results` : `/assessments/${a.id}`} className="tnum shrink-0 font-semibold text-primary hover:underline">
                            {a.status === "graded" && a.score !== null ? `${Math.round(a.score)}%` : "Open"}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-sm text-muted-foreground">No practice sets yet.</p>
                  )}
                  <Button asChild variant="outline" size="sm" className="mt-4">
                    <Link href="/dashboard/practice">
                      <Dumbbell aria-hidden /> Practice Center
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </div>

            {/* Charts */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <p className="eyebrow">Assessment performance</p>
                  <CardDescription>Score of each graded attempt for {o.target?.title ?? "your target role"}.</CardDescription>
                </CardHeader>
                <CardContent>
                  {trend.length > 0 ? (
                    <TrendChart data={trend} />
                  ) : (
                    <EmptyState icon={BarChart3} title="No graded attempts yet" description="Your score trend is drawn from real results once you complete an assessment." action={o.target ? <Button asChild variant="outline"><Link href="/dashboard/assessments">Open assessments</Link></Button> : undefined} className="py-8" />
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <p className="eyebrow">Weekly learning</p>
                  <CardDescription>Minutes of roadmap tasks completed, last 8 weeks.</CardDescription>
                </CardHeader>
                <CardContent>
                  {weekly.length > 0 ? (
                    <WeeklyChart data={weekly} />
                  ) : (
                    <EmptyState icon={BookOpen} title="No learning logged yet" description="Complete tasks on your learning roadmap and the time is recorded here." action={<Button asChild variant="outline"><Link href="/dashboard/roadmap">Open roadmap</Link></Button>} className="py-8" />
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <p className="eyebrow">Assessment history</p>
                <CardDescription>Your most recent stage assessments and practice sets.</CardDescription>
              </CardHeader>
              <CardContent>
                {o.history.length > 0 ? <HistoryTable rows={o.history} /> : <EmptyState icon={History} title="No attempts yet" description="Stage assessments and practice sets are listed here with their real scores." className="py-8" />}
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Roadmap */}
              <Card>
                <CardHeader>
                  <p className="eyebrow">Roadmap completion</p>
                </CardHeader>
                <CardContent>
                  {o.roadmap.total > 0 ? (
                    <>
                      <p className="tnum font-serif text-4xl font-medium tracking-tight">{o.roadmap.percent}%</p>
                      <Progress value={o.roadmap.percent} label="Roadmap completion" tone="gold" className="mt-3" />
                      <p className="tnum mt-3 text-sm text-muted-foreground">
                        {o.roadmap.done} of {o.roadmap.total} tasks done · {o.roadmap.minutesDone} min logged
                      </p>
                      <Link href="/dashboard/roadmap" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                        Continue roadmap <ArrowRight className="size-3.5" aria-hidden />
                      </Link>
                    </>
                  ) : (
                    <div className="space-y-3 text-sm text-muted-foreground">
                      <p>You do not have an active learning roadmap. One is built from your assessment results, so it targets what you actually need.</p>
                      <Button asChild variant="outline" size="sm">
                        <Link href="/dashboard/roadmap">Open roadmap</Link>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Activity */}
              <Card className="lg:col-span-2">
                <CardHeader className="flex-row items-end justify-between">
                  <p className="eyebrow">Recent activity</p>
                  {o.activity.length > 0 && (
                    <Link href="/dashboard/notifications" className="text-xs font-semibold text-primary hover:underline">
                      View all
                    </Link>
                  )}
                </CardHeader>
                <CardContent>
                  {o.activity.length > 0 ? (
                    <ul className="divide-y divide-border">
                      {o.activity.map((n) => {
                        const inner = (
                          <>
                            <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-border" : "bg-gold")} aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{n.title}</span>
                              {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
                            </span>
                            <time dateTime={n.createdAt.toISOString()} className="tnum shrink-0 text-xs text-muted-foreground">
                              {relativeTime(n.createdAt)}
                            </time>
                          </>
                        );
                        return (
                          <li key={n.id}>
                            {n.href ? (
                              <Link href={n.href} className="-mx-2 flex items-start gap-3 rounded-md px-2 py-3 hover:bg-accent">
                                {inner}
                              </Link>
                            ) : (
                              <div className="flex items-start gap-3 py-3">{inner}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Nothing yet. CV analyses, assessment results and unlocked stages will be listed here as they happen.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}
