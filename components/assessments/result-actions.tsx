"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Flag, MessageSquareWarning } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { flagQuestionAction, requestReviewAction } from "@/lib/actions/assessments";

function ReasonDialog({
  trigger,
  title,
  description,
  label,
  placeholder,
  min,
  max,
  submitLabel,
  successMessage,
  onSubmit,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  min: number;
  max: number;
  submitLabel: string;
  successMessage: string;
  onSubmit: (reason: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const length = reason.trim().length;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (loading) return;
        setOpen(o);
        if (!o) setError(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        <form
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            if (length < min) return setError(`Please write at least ${min} characters so a reviewer can act on it.`);
            setLoading(true);
            setError(null);
            try {
              const res = await onSubmit(reason.trim());
              if (res.ok) {
                toast.success(successMessage);
                setOpen(false);
                setReason("");
                router.refresh();
              } else setError(res.error);
            } catch {
              setError("We could not reach the server. Check your connection and try again.");
            }
            setLoading(false);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor={id} className="text-[13px] font-semibold">
              {label}
            </label>
            <Textarea id={id} rows={5} maxLength={max} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={placeholder} aria-invalid={Boolean(error)} aria-describedby={`${id}-hint`} required />
            <p id={`${id}-hint`} className="tnum flex justify-between text-xs text-muted-foreground">
              <span>Minimum {min} characters.</span>
              <span>
                {reason.length} / {max}
              </span>
            </p>
          </div>
          {error && <Alert tone="danger" title={error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" loading={loading}>
              {submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Sends an AI-evaluated written answer to a human reviewer. */
export function RequestReviewDialog({ answerId, questionNo }: { answerId: string; questionNo: number }) {
  return (
    <ReasonDialog
      trigger={
        <Button variant="outline" size="sm">
          <MessageSquareWarning aria-hidden /> Request review<span className="sr-only"> of question {questionNo}</span>
        </Button>
      }
      title="Request a review of this mark"
      description="A reviewer will re-read your answer against the rubric. Marks can stay the same or be adjusted; your result is recalculated if they change."
      label="Why do you think the marks or feedback are wrong?"
      placeholder="For example: criterion 2 says I did not mention indexing, but my second paragraph covers it."
      min={10}
      max={800}
      submitLabel="Send for review"
      successMessage="Review requested. You will be notified when it is resolved."
      onSubmit={async (reason) => {
        const res = await requestReviewAction(answerId, reason);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      }}
    />
  );
}

/** Reports a defective question (wrong key, ambiguous wording, out of scope) to the administrators. */
export function ReportQuestionDialog({ questionId, questionNo, alreadyReported }: { questionId: string; questionNo: number; alreadyReported: boolean }) {
  return (
    <ReasonDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <Flag aria-hidden /> {alreadyReported ? "Update your report" : "Report a problem with this question"}
          <span className="sr-only"> (question {questionNo})</span>
        </Button>
      }
      title="Report a problem with this question"
      description="Use this when a question is ambiguous, has a wrong answer key, or is outside the role's requirements. Reports are reviewed by an administrator."
      label="What is wrong with the question?"
      placeholder="For example: options B and C are both correct because…"
      min={5}
      max={500}
      submitLabel="Send report"
      successMessage="Thank you. The question has been reported."
      onSubmit={async (reason) => {
        const res = await flagQuestionAction(questionId, reason);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      }}
    />
  );
}
