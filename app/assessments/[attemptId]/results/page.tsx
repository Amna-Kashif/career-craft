import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, Gauge, Minus, RotateCcw, X } from "lucide-react";
import { GradingPoller } from "@/components/assessments/grading-poller";
import { ReportQuestionDialog, RequestReviewDialog } from "@/components/assessments/result-actions";
import { DISCLAIMER, num } from "@/components/assessments/shared";
import { ScoreBreakdown, TopicPerformance } from "@/components/assessments/result-breakdown";
import { StartStageButton } from "@/components/assessments/start-buttons";
import { RepeatPracticeButton } from "@/components/practice/topic-practice-button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { isObjective, QUESTION_TYPE_LABEL } from "@/lib/ai/schemas";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getAttemptResult } from "@/lib/services/assessments";
import { cn, formatDateTime, formatDuration } from "@/lib/utils";

export const metadata: Metadata = { title: "Assessment results" };

type Result = NonNullable<Awaited<ReturnType<typeof getAttemptResult>>>;
type ResultQuestion = Result["questions"][number];

const CONFIDENCE = { high: "High", medium: "Medium", low: "Low" } as const;
const DISPUTE = {
  open: { label: "Review requested", tone: "warning" as const, text: "A reviewer will re-read this answer. You will be notified when the review is resolved." },
  upheld: { label: "Review complete — marks upheld", tone: "neutral" as const, text: "A reviewer re-read this answer and kept the original marks." },
  adjusted: { label: "Review complete — marks adjusted", tone: "success" as const, text: "A reviewer changed the marks for this answer and your result was recalculated." },
};

function scoreTone(percent: number, pass: number) {
  return percent >= pass ? ("success" as const) : percent >= pass - 20 ? ("warning" as const) : ("danger" as const);
}

function Header({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <header className="mb-8">
      <p className="eyebrow mb-2">{eyebrow}</p>
      <h1 className="display text-3xl sm:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 text-sm text-muted-foreground sm:text-[15px]">{subtitle}</p>}
    </header>
  );
}

export default async function ResultsPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const user = await requireOnboardedUser();
  const data = await getAttemptResult(user.id, attemptId);
  if (!data) notFound();
  const { attempt, meta, result } = data;
  const practice = attempt.kind === "practice";
  const eyebrow = practice ? "Practice set" : meta.position ? `Stage ${String(meta.position).padStart(2, "0")} · Attempt ${attempt.attemptNo}` : `Attempt ${attempt.attemptNo}`;

  if (attempt.status === "in_progress" || attempt.status === "ready" || attempt.status === "generating" || attempt.status === "generation_failed") redirect(`/assessments/${attempt.id}`);

  if (attempt.status === "grading" || !result) {
    return (
      <div className="mx-auto max-w-2xl">
        <Header eyebrow={eyebrow} title="Grading your answers" subtitle={`${meta.title}${meta.targetTitle ? ` · ${meta.targetTitle}` : ""}`} />
        <GradingPoller attemptId={attempt.id} initialError={attempt.error} />
      </div>
    );
  }

  const s = result.summary;
  const passed = result.passed;
  const backHref = practice ? "/dashboard/practice" : "/dashboard/assessments";
  const lowConfidence = data.questions.filter((q) => q.answer?.feedback?.confidence === "low").length;

  return (
    <div className="mx-auto max-w-4xl">
      <Header eyebrow={eyebrow} title={meta.title} subtitle={`${meta.targetTitle ? `${meta.targetTitle} · ` : ""}Submitted ${formatDateTime(attempt.submittedAt)}${attempt.autoSubmitted ? " · submitted automatically when time ran out" : ""}`} />

      {/* Score summary */}
      <Card className="mb-6 overflow-hidden">
        <div className="grid gap-px bg-border md:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
          <div className="bg-card p-6 sm:p-8">
            <p className="eyebrow">Your score</p>
            <p className="tnum mt-2 font-serif text-6xl font-medium tracking-tight">
              {num(result.score)}
              <span className="text-3xl text-muted-foreground">%</span>
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {practice ? <Badge tone="primary">Practice — no pass mark</Badge> : <Badge tone={passed ? "success" : "warning"}>{passed ? "Passed" : "Not passed yet"}</Badge>}
              {!practice && <span className="tnum text-sm text-muted-foreground">Pass mark {attempt.passingScore}%</span>}
            </div>
            {!practice && (
              <div className="relative mt-5">
                <Progress value={result.score} tone={passed ? "success" : "warning"} label="Score against the pass mark" className="h-2" />
                <span className="absolute -top-1 h-4 w-0.5 bg-foreground" style={{ left: `${attempt.passingScore}%` }} aria-hidden />
              </div>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
            {[
              { k: "Marks", v: `${num(s.awardedMarks)} / ${num(s.totalMarks)}` },
              { k: "Answered", v: `${s.answered} / ${s.questionCount}` },
              { k: "Time taken", v: formatDuration(result.durationSeconds) },
              { k: "Avg difficulty", v: `${num(s.avgDifficulty)} / 5` },
            ].map((m) => (
              <div key={m.k} className="bg-card p-5">
                <dt className="eyebrow">{m.k}</dt>
                <dd className="tnum mt-1.5 font-serif text-2xl font-medium tracking-tight">{m.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <div className="mb-6 space-y-3">
        {!practice && passed && (
          <Alert tone="success" title="Stage passed">
            You met the pass mark{attempt.minEssentialScore > 0 ? " and the minimum on every essential skill tested" : ""}. If a later stage was locked behind this one, it is now available on your pathway.
          </Alert>
        )}
        {!practice && !passed && s.essentialFailures.length === 0 && (
          <Alert tone="warning" title={`${num(Math.max(0, attempt.passingScore - result.score))} points below the pass mark`}>
            You need {attempt.passingScore}% to pass this stage. Review the feedback below, practise the weaker competencies, then retake with a new set of questions.
          </Alert>
        )}
        {!practice && s.essentialFailures.length > 0 && (
          <Alert tone="warning" title="Essential skills below the minimum">
            <p>
              Passing requires at least {attempt.minEssentialScore}% on every essential skill tested, in addition to the overall pass mark{result.score >= attempt.passingScore ? ", which you did reach" : ""}. Below the minimum in this attempt:
            </p>
            <ul className="mt-2 list-disc pl-5">
              {s.essentialFailures.map((name) => {
                const c = data.competencies.find((x) => x.competency === name);
                return (
                  <li key={name}>
                    <span className="font-semibold text-foreground">{name}</span>
                    {c ? ` — ${num(c.percent)}% (${num(c.awarded)} of ${num(c.possible)} marks)` : ""}
                  </li>
                );
              })}
            </ul>
          </Alert>
        )}
        {practice && (
          <Alert tone="info" title="Recorded as evidence">
            Practice uses the same stored questions as your assessments but is tracked separately. It does not count toward stage progress or your readiness score. It does update your topic performance, which feeds your weak and strong topic lists.
          </Alert>
        )}
        {lowConfidence > 0 && (
          <Alert tone="info" title={`${lowConfidence} written answer${lowConfidence === 1 ? " was" : "s were"} evaluated with low confidence`}>
            The AI evaluator was unsure about {lowConfidence === 1 ? "this answer" : "these answers"}. If the marks look wrong, use “Request review” on the question and a reviewer will re-read it.
          </Alert>
        )}
      </div>

      {data.counts && (
        <ScoreBreakdown
          counts={data.counts}
          awarded={s.awardedMarks}
          totalMarks={s.totalMarks}
          score={result.score}
          practice={practice}
          passed={passed}
          passMark={attempt.passingScore}
          duration={formatDuration(result.durationSeconds)}
          difficulty={`${num(s.avgDifficulty)} / 5 average`}
        />
      )}
      <TopicPerformance topics={data.topics} />

      {/* Competency breakdown */}
      {data.competencies.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Competency breakdown</CardTitle>
            <CardDescription>Marks earned per competency in this attempt, weakest first.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {data.competencies.map((c) => (
                <li key={c.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 font-semibold">
                      {c.competency}
                      {s.essentialFailures.includes(c.competency) && (
                        <Badge tone="danger" className="ml-2 align-middle">
                          Below essential minimum
                        </Badge>
                      )}
                    </span>
                    <span className="tnum shrink-0 text-muted-foreground">
                      <span className="font-semibold text-foreground">{num(c.percent)}%</span> · {num(c.awarded)} / {num(c.possible)} marks
                    </span>
                  </div>
                  <Progress value={c.percent} tone={scoreTone(c.percent, attempt.passingScore)} label={`${c.competency} score`} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Question review */}
      <section aria-labelledby="review-heading" className="mb-8">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 id="review-heading" className="font-serif text-2xl font-medium tracking-tight">
              Question review
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Your answer, the correct answer and the reasoning for every question.</p>
          </div>
        </div>
        <ol className="space-y-4">
          {data.questions.map((q, i) => (
            <QuestionReview key={q.id} q={q} n={i + 1} />
          ))}
        </ol>
      </section>

      {/* Footer actions */}
      <div className="no-print flex flex-wrap items-center gap-2 border-t border-border pt-6">
        <Button asChild variant="outline">
          <Link href={backHref}>
            <ArrowLeft aria-hidden /> Back to {practice ? "Practice Center" : "pathway"}
          </Link>
        </Button>
        {practice && attempt.practiceScope ? (
          <RepeatPracticeButton scope={attempt.practiceScope} />
        ) : attempt.assessmentId ? (
          <StartStageButton assessmentId={attempt.assessmentId} variant="secondary">
            <RotateCcw aria-hidden /> Retake with new questions
          </StartStageButton>
        ) : null}
        <Button asChild>
          <Link href="/dashboard/readiness">
            <Gauge aria-hidden /> View readiness report
          </Link>
        </Button>
      </div>
      <p className="mt-6 text-xs text-muted-foreground">{DISCLAIMER}</p>
    </div>
  );
}

function QuestionReview({ q, n }: { q: ResultQuestion; n: number }) {
  const a = q.answer;
  const awarded = a?.awardedMarks ?? 0;
  const value = a?.value ?? {};
  const objective = isObjective(q.type);
  const unanswered =
    !a ||
    (q.type === "mcq_single" || q.type === "mcq_multi"
      ? (value.optionIds?.length ?? 0) === 0
      : q.type === "true_false"
        ? typeof value.bool !== "boolean"
        : q.type === "numerical"
          ? typeof value.number !== "number"
          : (value.text ?? "").trim() === "");
  const outcome = unanswered
    ? { label: "Not answered", tone: "neutral" as const, icon: Minus }
    : awarded >= q.maxMarks
      ? { label: objective ? "Correct" : "Full marks", tone: "success" as const, icon: Check }
      : awarded > 0
        ? { label: "Partial credit", tone: "warning" as const, icon: Minus }
        : { label: objective ? "Incorrect" : "No marks", tone: "danger" as const, icon: X };
  const OutcomeIcon = outcome.icon;
  const fb = a?.feedback ?? null;
  const dispute = a?.disputeStatus ? DISPUTE[a.disputeStatus] : null;

  return (
    <li className="rounded-lg border border-border bg-card shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="eyebrow">
            Question <span className="tnum">{n}</span>
          </h3>
          <Badge tone="primary">{q.competency}</Badge>
          <Badge>{QUESTION_TYPE_LABEL[q.type]}</Badge>
          <span className="tnum text-xs text-muted-foreground">Difficulty {q.difficulty} / 5</span>
        </div>
        <div className="flex items-center gap-2.5">
          <Badge tone={outcome.tone}>
            <OutcomeIcon className="size-3" aria-hidden /> {outcome.label}
          </Badge>
          <span className="tnum text-sm font-bold">
            {num(awarded)} / {num(q.maxMarks)}
          </span>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        {q.context && <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/60 p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap">{q.context}</pre>}
        <p className="text-[15px] leading-relaxed font-medium whitespace-pre-wrap">{q.text}</p>

        {(q.type === "mcq_single" || q.type === "mcq_multi") && (
          <ul className="space-y-2" aria-label="Answer options">
            {q.options.map((o, i) => {
              const chosen = value.optionIds?.includes(o.id) ?? false;
              return (
                <li
                  key={o.id}
                  className={cn(
                    "flex items-start gap-3 rounded-md border p-3 text-sm",
                    o.isCorrect ? "border-success/40 bg-success/10" : chosen ? "border-destructive/40 bg-destructive-soft" : "border-border",
                  )}
                >
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center" aria-hidden>
                    {o.isCorrect ? <Check className="size-4 text-success" /> : chosen ? <X className="size-4 text-destructive" /> : null}
                  </span>
                  <span className="tnum w-4 shrink-0 font-semibold text-muted-foreground" aria-hidden>
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap">{o.text}</span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                    {chosen && <Badge tone={o.isCorrect ? "success" : "danger"}>Your choice</Badge>}
                    {o.isCorrect && <Badge tone="success">Correct answer</Badge>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {q.type === "true_false" && q.answerKey.kind === "boolean" && (
          <dl className="grid gap-3 sm:grid-cols-2">
            <AnswerBox label="Your answer" tone={unanswered ? "neutral" : a?.isCorrect ? "success" : "danger"}>
              {typeof value.bool === "boolean" ? (value.bool ? "True" : "False") : "Not answered"}
            </AnswerBox>
            <AnswerBox label="Correct answer" tone="success">
              {q.answerKey.value ? "True" : "False"}
            </AnswerBox>
          </dl>
        )}

        {q.type === "numerical" && q.answerKey.kind === "numeric" && (
          <dl className="grid gap-3 sm:grid-cols-2">
            <AnswerBox label="Your answer" tone={unanswered ? "neutral" : a?.isCorrect ? "success" : "danger"}>
              {typeof value.number === "number" ? `${value.number}${q.answerKey.unit ? ` ${q.answerKey.unit}` : ""}` : "Not answered"}
            </AnswerBox>
            <AnswerBox label="Correct answer" tone="success">
              {q.answerKey.value}
              {q.answerKey.tolerance > 0 ? ` ± ${q.answerKey.tolerance}` : ""}
              {q.answerKey.unit ? ` ${q.answerKey.unit}` : ""}
              {q.answerKey.tolerance > 0 && <span className="mt-1 block text-xs font-normal text-muted-foreground">Any value within the tolerance is accepted.</span>}
            </AnswerBox>
          </dl>
        )}

        {!objective && (
          <div className="space-y-4">
            <div>
              <p className="eyebrow mb-2">Your answer</p>
              {unanswered ? (
                <p className="rounded-md border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">Not answered.</p>
              ) : (
                <p className={cn("rounded-md border border-border bg-muted/40 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap", q.type === "code_reading" && "font-mono text-[13px]")}>{value.text}</p>
              )}
            </div>

            {a?.gradedBy === "ai" && fb && (
              <div className="rounded-md border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
                  <p className="text-[13px] font-bold">Rubric feedback</p>
                  <Badge tone={fb.confidence === "low" ? "warning" : "neutral"}>AI-evaluated — confidence: {fb.confidence ? CONFIDENCE[fb.confidence] : "not reported"}</Badge>
                </div>
                <div className="space-y-4 p-4">
                  {fb.criteria && fb.criteria.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[480px] text-left text-sm">
                        <caption className="sr-only">Marks per rubric criterion for question {n}</caption>
                        <thead>
                          <tr className="border-b border-border">
                            <th scope="col" className="eyebrow py-2 pr-4 font-bold">
                              Criterion
                            </th>
                            <th scope="col" className="eyebrow py-2 pr-4 font-bold whitespace-nowrap">
                              Marks
                            </th>
                            <th scope="col" className="eyebrow py-2 font-bold">
                              Evidence in your answer
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {fb.criteria.map((c, ci) => (
                            <tr key={ci} className="border-b border-border align-top last:border-0">
                              <th scope="row" className="py-2.5 pr-4 font-medium">
                                {c.criterion}
                              </th>
                              <td className="tnum py-2.5 pr-4 font-bold whitespace-nowrap">
                                {num(c.awarded)} / {num(c.max)}
                              </td>
                              <td className="py-2.5 text-muted-foreground">{c.evidence || "No supporting evidence found in the answer."}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {fb.summary && <p className="text-sm leading-relaxed">{fb.summary}</p>}
                  {fb.confidence === "low" && !a.disputeStatus && (
                    <p className="text-sm text-warning">The evaluator reported low confidence in this mark. If you believe it is wrong, request a review and a person will re-read your answer.</p>
                  )}
                </div>
              </div>
            )}
            {a?.gradedBy === "admin" && fb?.summary && (
              <div className="rounded-md border border-border p-4">
                <Badge tone="primary">Marked by a reviewer</Badge>
                <p className="mt-2 text-sm leading-relaxed">{fb.summary}</p>
              </div>
            )}

            {q.modelAnswer && (
              <details className="group rounded-md border border-border">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[13px] font-bold [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /> Model answer
                </summary>
                <p className="border-t border-border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">{q.modelAnswer}</p>
              </details>
            )}
          </div>
        )}

        {q.explanation && (
          <div className="border-l-2 border-gold pl-4">
            <p className="eyebrow mb-1">Explanation</p>
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">{q.explanation}</p>
          </div>
        )}

        {dispute && (
          <div className="rounded-md border border-border bg-muted/40 p-4 text-sm">
            <Badge tone={dispute.tone}>{dispute.label}</Badge>
            <p className="mt-2 text-muted-foreground">{dispute.text}</p>
            {a?.disputeResolution && (
              <p className="mt-2">
                <span className="font-semibold">Reviewer’s note: </span>
                {a.disputeResolution}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 sm:px-6">
        <div>{a && a.gradedBy === "ai" && !a.disputeStatus && <RequestReviewDialog answerId={a.id} questionNo={n} />}</div>
        <div className="flex items-center gap-2">
          {q.userFlagged && <Badge tone="neutral">Reported</Badge>}
          <ReportQuestionDialog questionId={q.id} questionNo={n} alreadyReported={q.userFlagged} />
        </div>
      </div>
    </li>
  );
}

function AnswerBox({ label, tone, children }: { label: string; tone: "success" | "danger" | "neutral"; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-md border p-3.5", tone === "success" && "border-success/40 bg-success/10", tone === "danger" && "border-destructive/40 bg-destructive-soft", tone === "neutral" && "border-dashed border-border")}>
      <dt className="eyebrow">{label}</dt>
      <dd className="tnum mt-1 text-[15px] font-semibold">{children}</dd>
    </div>
  );
}
