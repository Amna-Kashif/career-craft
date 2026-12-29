import { Check, Minus } from "lucide-react";
import { Progress } from "@/components/ui/card";
import type { InterviewFeedback } from "@/lib/ai/schemas";
import { cn } from "@/lib/utils";

export const FEEDBACK_SCOPE_NOTE =
  "Feedback evaluates the content of your answer only. It does not assess personality, voice, appearance or any personal characteristic, and it does not predict hiring decisions.";

const DIMENSIONS: { key: "relevance" | "clarity" | "completeness" | "technicalAccuracy" | "structure" | "examples"; label: string }[] = [
  { key: "relevance", label: "Relevance" },
  { key: "clarity", label: "Clarity" },
  { key: "completeness", label: "Completeness" },
  { key: "technicalAccuracy", label: "Technical accuracy" },
  { key: "structure", label: "Structure" },
  { key: "examples", label: "Use of relevant examples" },
];

const STAR: { key: "situation" | "task" | "action" | "result"; label: string; hint: string }[] = [
  { key: "situation", label: "Situation", hint: "The context you were in" },
  { key: "task", label: "Task", hint: "What you were responsible for" },
  { key: "action", label: "Action", hint: "What you personally did" },
  { key: "result", label: "Result", hint: "What came of it" },
];

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="eyebrow mb-2.5">{title}</h4>
      {children}
    </section>
  );
}

export function FeedbackPanel({ feedback, score, whatGoodLooksLike }: { feedback: InterviewFeedback; score: number | null; whatGoodLooksLike: string }) {
  return (
    <div className="space-y-7 rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
        <div>
          <p className="eyebrow">Feedback on your answer</p>
          <h3 className="mt-1 font-serif text-2xl font-medium tracking-tight">How this answer reads</h3>
        </div>
        {score !== null && (
          <div className="text-right">
            <p className="eyebrow">Answer score</p>
            <p className="tnum font-serif text-3xl font-medium">{Math.round(score)}%</p>
          </div>
        )}
      </div>

      <Section title="Six dimensions, each scored 0–10">
        <ul className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          {DIMENSIONS.map((d) => {
            const dim = feedback[d.key];
            return (
              <li key={d.key}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold">{d.label}</span>
                  <span className="tnum text-sm text-muted-foreground">
                    <span className="font-semibold text-foreground">{fmt(dim.score)}</span> / 10
                  </span>
                </div>
                <Progress value={dim.score * 10} tone={dim.score >= 7 ? "success" : dim.score >= 4 ? "gold" : "danger"} label={`${d.label}: ${fmt(dim.score)} out of 10`} />
                {dim.note && <p className="mt-2 text-sm text-muted-foreground">{dim.note}</p>}
              </li>
            );
          })}
        </ul>
      </Section>

      {feedback.star.applicable && (
        <Section title="STAR method checklist">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {STAR.map((s) => {
              const present = feedback.star[s.key];
              return (
                <li key={s.key} className={cn("flex items-start gap-2.5 rounded-md border p-3", present ? "border-success/25 bg-success/10" : "border-border bg-muted/50")}>
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm", present ? "bg-success text-white" : "border border-input text-muted-foreground")}>
                    {present ? <Check className="size-3.5" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {s.label} <span className="sr-only">—</span>
                      <span className={cn("ml-1 text-xs font-medium", present ? "text-success" : "text-muted-foreground")}>{present ? "Present" : "Missing"}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">{s.hint}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {feedback.star.note && <p className="mt-3 text-sm text-muted-foreground">{feedback.star.note}</p>}
        </Section>
      )}

      <div className="grid gap-7 md:grid-cols-2">
        <Section title="Strengths">
          {feedback.strengths.length ? (
            <ul className="space-y-2 text-sm">
              {feedback.strengths.map((s, i) => (
                <li key={i} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-success" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No specific strengths were identified in this answer.</p>
          )}
        </Section>
        <Section title="What to improve">
          {feedback.improvements.length ? (
            <ul className="space-y-2 text-sm">
              {feedback.improvements.map((s, i) => (
                <li key={i} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No specific improvements were suggested for this answer.</p>
          )}
        </Section>
      </div>

      {whatGoodLooksLike && (
        <Section title="What a strong answer contains">
          <p className="text-sm leading-relaxed">{whatGoodLooksLike}</p>
        </Section>
      )}

      {feedback.improvedAnswer && (
        <Section title="Improved example answer">
          <div className="rounded-md border border-border border-l-2 border-l-gold bg-muted/50 p-4">
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{feedback.improvedAnswer}</p>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Text in [square brackets] marks details only you can supply, such as real figures, names or outcomes. Replace them with facts from your own experience; never use invented ones.
          </p>
        </Section>
      )}

      <p className="border-t border-border pt-4 text-xs text-muted-foreground">{FEEDBACK_SCOPE_NOTE}</p>
    </div>
  );
}
