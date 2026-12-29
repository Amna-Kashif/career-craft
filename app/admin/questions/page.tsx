import type { Metadata } from "next";
import { createHmac } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Check, Flag } from "lucide-react";
import { ResolveFlagButton } from "@/components/admin/resolve-flag-button";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui/card";
import { QUESTION_TYPE_LABEL } from "@/lib/ai/schemas";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { generatedQuestions } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Flagged questions" };

/** Short keyed hash: repeated reports by one person can be recognised, but the label cannot be traced back to an account. */
const anonymise = (userId: string) => `Reporter ${createHmac("sha256", env.authSecret ?? "careercraft-flag-reporter").update(userId).digest("hex").slice(0, 6).toUpperCase()}`;

export default async function AdminFlaggedQuestionsPage() {
  await requireAdmin();
  const rows = await db.query.generatedQuestions.findMany({
    where: and(eq(generatedQuestions.userFlagged, true), isNull(generatedQuestions.flagResolvedAt)),
    orderBy: [asc(generatedQuestions.createdAt)],
    limit: 100,
    with: { options: true, rubric: true },
  });

  return (
    <>
      <PageHeader eyebrow="Administration" title="Flagged questions" description="Questions users reported as wrong, unclear or unfair. Check the question against its answer key, then mark the flag as resolved." />
      <Alert className="mb-6">Each entry shows the question, its answer key and the reason given. The reporter&apos;s answer and identity are not shown; the reporter label is an anonymised reference.</Alert>

      {rows.length === 0 ? (
        <EmptyState icon={Flag} title="No open flags" description="When a user reports a question, it appears here with its answer key and their reason." />
      ) : (
        <ul className="space-y-5">
          {rows.map((q) => {
            const options = [...q.options].sort((a, b) => a.position - b.position);
            const key = q.answerKey;
            return (
              <li key={q.id} className="rounded-lg border border-border bg-card shadow-soft">
                <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
                  <Badge tone="primary">{QUESTION_TYPE_LABEL[q.type] ?? q.type}</Badge>
                  <Badge>{q.competency}</Badge>
                  {q.essential && <Badge tone="gold">Essential</Badge>}
                  <span className="tnum text-xs text-muted-foreground">
                    Difficulty {q.difficulty} · {q.maxMarks} {q.maxMarks === 1 ? "mark" : "marks"} · generated {formatDate(q.createdAt)}
                  </span>
                  <div className="ml-auto">
                    <ResolveFlagButton questionId={q.id} />
                  </div>
                </div>

                <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <div className="min-w-0 space-y-4">
                    {q.context && (
                      <div>
                        <p className="eyebrow mb-1.5">Context</p>
                        <p className="rounded-md border border-border bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-wrap">{q.context}</p>
                      </div>
                    )}
                    <div>
                      <p className="eyebrow mb-1.5">Question</p>
                      <p className="text-[15px] leading-relaxed font-medium whitespace-pre-wrap">{q.text}</p>
                    </div>

                    {options.length > 0 && (
                      <div>
                        <p className="eyebrow mb-1.5">Options</p>
                        <ol className="space-y-1.5">
                          {options.map((o, i) => (
                            <li key={o.id} className={cn("flex items-start gap-2.5 rounded-md border px-3 py-2 text-sm", o.isCorrect ? "border-success/30 bg-success/10" : "border-border")}>
                              <span className="tnum mt-0.5 w-4 shrink-0 text-xs font-bold text-muted-foreground">{String.fromCharCode(65 + i)}</span>
                              <span className="min-w-0 flex-1">{o.text}</span>
                              {o.isCorrect && (
                                <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-success">
                                  <Check className="size-3.5" aria-hidden /> Correct
                                </span>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {key.kind === "boolean" && (
                      <p className="text-sm">
                        <span className="eyebrow mr-2">Answer key</span>
                        <span className="font-semibold">{key.value ? "True" : "False"}</span>
                      </p>
                    )}
                    {key.kind === "numeric" && (
                      <p className="tnum text-sm">
                        <span className="eyebrow mr-2">Answer key</span>
                        <span className="font-semibold">
                          {key.value}
                          {key.unit ? ` ${key.unit}` : ""}
                        </span>
                        <span className="text-muted-foreground"> · accepted within ±{key.tolerance}</span>
                      </p>
                    )}

                    {q.rubric && (
                      <div className="space-y-3">
                        <div>
                          <p className="eyebrow mb-1.5">Rubric</p>
                          <ul className="divide-y divide-border rounded-md border border-border text-sm">
                            {q.rubric.criteria.map((c, i) => (
                              <li key={i} className="flex items-start justify-between gap-3 px-3 py-2">
                                <span className="min-w-0">{c.criterion}</span>
                                <span className="tnum shrink-0 font-semibold">
                                  {c.points} {c.points === 1 ? "pt" : "pts"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        {q.rubric.modelAnswer && (
                          <div>
                            <p className="eyebrow mb-1.5">Model answer</p>
                            <p className="rounded-md border border-border bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-wrap">{q.rubric.modelAnswer}</p>
                          </div>
                        )}
                      </div>
                    )}

                    {q.explanation && (
                      <div>
                        <p className="eyebrow mb-1.5">Explanation shown after grading</p>
                        <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">{q.explanation}</p>
                      </div>
                    )}
                  </div>

                  <aside className="min-w-0 self-start rounded-md border border-warning/30 bg-warning/10 p-4">
                    <p className="eyebrow mb-1.5">Reason for the flag</p>
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{q.userFlagReason || "No reason was given."}</p>
                    <p className="mt-3 font-mono text-xs text-muted-foreground">{anonymise(q.userId)}</p>
                  </aside>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
