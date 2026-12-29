"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye } from "lucide-react";
import { toast } from "sonner";
import { Alert, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { openDisputeAction, resolveDisputeAction, type DisputeDetail } from "@/lib/actions/admin";
import { cn, formatDateTime } from "@/lib/utils";

export type DisputeRow = { answerId: string; questionText: string; competency: string; typeLabel: string; maxMarks: number; awardedMarks: number | null; disputedAt: string | null };

function Block({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={className}>
      <h3 className="eyebrow mb-1.5">{title}</h3>
      {children}
    </section>
  );
}

function ResolveForm({ detail, onResolved }: { detail: DisputeDetail; onResolved: () => void }) {
  const router = useRouter();
  const max = detail.question.maxMarks;
  const [decision, setDecision] = useState<"uphold" | "adjust">("uphold");
  const [marks, setMarks] = useState(String(detail.awardedMarks ?? 0));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const m = Number(marks);
  const marksError =
    decision !== "adjust"
      ? undefined
      : marks.trim() === "" || !Number.isFinite(m) || m < 0 || m > max
        ? `Enter a mark from 0 to ${max}.`
        : m === (detail.awardedMarks ?? 0)
          ? "This is the current mark. Choose “Uphold” to keep it."
          : undefined;
  const noteError = note.trim().length > 0 && note.trim().length < 10 ? "Write at least 10 characters." : undefined;
  const canSubmit = note.trim().length >= 10 && !marksError;

  return (
    <form
      noValidate
      className="space-y-4 rounded-md border border-border bg-muted/40 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canSubmit) return;
        setBusy(true);
        setError(null);
        try {
          const res = await resolveDisputeAction(detail.answerId, decision === "adjust" ? { decision, marks: m, note } : { decision, note });
          if (!res.ok) {
            setError(res.error);
            return;
          }
          toast.success(decision === "adjust" ? "Marks adjusted, result recalculated and the user notified." : "Marks upheld and the user notified.");
          onResolved();
          router.refresh();
        } catch {
          setError("The request did not reach the server. Check your connection and try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">Decision</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              { value: "uphold", label: "Uphold", hint: "The original marks stand." },
              { value: "adjust", label: "Adjust marks", hint: "Set a new mark; the result is recalculated." },
            ] as const
          ).map((o) => (
            <label key={o.value} className={cn("flex cursor-pointer items-start gap-2.5 rounded-md border bg-card p-3 text-sm", decision === o.value ? "border-primary" : "border-border")}>
              <input type="radio" name="decision" value={o.value} checked={decision === o.value} onChange={() => setDecision(o.value)} className="mt-0.5 accent-[var(--primary)]" />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="block text-xs text-muted-foreground">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {decision === "adjust" && (
        <Field label={`New mark (0–${max})`} htmlFor="dispute-marks" error={marksError} hint={`Currently ${detail.awardedMarks ?? 0} of ${max}`}>
          <Input id="dispute-marks" type="number" inputMode="decimal" min={0} max={max} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} aria-invalid={marksError ? true : undefined} className="tnum max-w-32" />
        </Field>
      )}

      <Field label="Resolution note" htmlFor="dispute-note" error={noteError} hint="Required. The user sees this note with the outcome.">
        <Textarea id="dispute-note" value={note} maxLength={800} rows={3} onChange={(e) => setNote(e.target.value)} placeholder="Explain the decision with reference to the rubric." aria-invalid={noteError ? true : undefined} />
      </Field>

      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex justify-end">
        <Button type="submit" loading={busy} disabled={!canSubmit}>
          {decision === "adjust" ? "Adjust marks and notify user" : "Uphold marks and notify user"}
        </Button>
      </div>
    </form>
  );
}

export function DisputeList({ rows }: { rows: DisputeRow[] }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [detail, setDetail] = useState<DisputeDetail | null>(null);

  const open = async (answerId: string) => {
    setOpening(answerId);
    try {
      const res = await openDisputeAction(answerId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setDetail(res.data);
    } catch {
      toast.error("The dispute could not be opened. Check your connection and try again.");
    } finally {
      setOpening(null);
    }
  };

  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card shadow-soft">
        {rows.map((r) => (
          <li key={r.answerId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <Badge tone="primary">{r.typeLabel}</Badge>
                <Badge>{r.competency}</Badge>
                <span className="text-xs text-muted-foreground">Requested {formatDateTime(r.disputedAt)}</span>
              </div>
              <p className="line-clamp-2 text-sm font-medium">{r.questionText}</p>
            </div>
            <p className="tnum shrink-0 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{r.awardedMarks ?? 0}</span> / {r.maxMarks} marks
            </p>
            <Button size="sm" variant="outline" loading={opening === r.answerId} disabled={opening !== null} onClick={() => open(r.answerId)}>
              {opening !== r.answerId && <Eye aria-hidden />} Open dispute
            </Button>
          </li>
        ))}
      </ul>

      <Dialog open={detail !== null} onOpenChange={(o) => !o && setDetail(null)}>
        {detail && (
          <DialogContent title="Review disputed answer" description="This access has been recorded in the audit log." className="max-w-3xl">
            <div className="space-y-5">
              <Block title="Question">
                {detail.question.context && <p className="mb-2 rounded-md border border-border bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-wrap">{detail.question.context}</p>}
                <p className="text-[15px] leading-relaxed font-medium whitespace-pre-wrap">{detail.question.text}</p>
                <p className="tnum mt-1.5 text-xs text-muted-foreground">
                  {detail.question.competency} · {detail.question.maxMarks} {detail.question.maxMarks === 1 ? "mark" : "marks"} available
                </p>
              </Block>

              <div className="grid gap-5 md:grid-cols-2">
                <Block title="Rubric">
                  {detail.rubric.length ? (
                    <ul className="divide-y divide-border rounded-md border border-border text-sm">
                      {detail.rubric.map((c, i) => (
                        <li key={i} className="flex items-start justify-between gap-3 px-3 py-2">
                          <span className="min-w-0">{c.criterion}</span>
                          <span className="tnum shrink-0 font-semibold">{c.points}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No rubric is stored for this question.</p>
                  )}
                </Block>
                <Block title="Model answer">
                  <p className="rounded-md border border-border bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-wrap">{detail.modelAnswer || "No model answer is stored for this question."}</p>
                </Block>
              </div>

              <Block title="Disputed answer">
                <p className="rounded-md border border-border border-l-2 border-l-gold p-3 text-sm leading-relaxed whitespace-pre-wrap">{detail.answerText || "The answer was left empty."}</p>
              </Block>

              <Block title={`AI evaluation · ${detail.awardedMarks ?? 0} of ${detail.question.maxMarks} marks${detail.feedback?.confidence ? ` · ${detail.feedback.confidence} confidence` : ""}`}>
                {detail.feedback ? (
                  <div className="space-y-2">
                    {detail.feedback.criteria.length > 0 && (
                      <ul className="divide-y divide-border rounded-md border border-border text-sm">
                        {detail.feedback.criteria.map((c, i) => (
                          <li key={i} className="px-3 py-2">
                            <div className="flex items-start justify-between gap-3">
                              <span className="min-w-0 font-medium">{c.criterion}</span>
                              <span className="tnum shrink-0 font-semibold">
                                {c.awarded} / {c.max}
                              </span>
                            </div>
                            {c.evidence && <p className="mt-0.5 text-xs text-muted-foreground">{c.evidence}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {detail.feedback.summary && <p className="text-sm leading-relaxed text-muted-foreground">{detail.feedback.summary}</p>}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No AI feedback is stored for this answer.</p>
                )}
              </Block>

              <Block title="User's reason for requesting a review">
                <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm leading-relaxed whitespace-pre-wrap">{detail.reason || "No reason was given."}</p>
              </Block>

              <ResolveForm key={detail.answerId} detail={detail} onResolved={() => setDetail(null)} />
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
