"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { deleteInterviewAction } from "@/lib/actions/studio";
import { INTERVIEW_TYPE_LABEL, type InterviewType } from "@/lib/ai/schemas";
import { formatDate } from "@/lib/utils";
import { ConfirmDialog } from "./confirm-dialog";

export type HistoryRow = { id: string; type: string; targetTitle: string; status: "in_progress" | "completed"; overallScore: number | null; createdAt: string; questionCount: number; answered: number };

export const interviewTypeLabel = (type: string) => INTERVIEW_TYPE_LABEL[type as InterviewType] ?? "Interview";

export function SessionHistory({ rows }: { rows: HistoryRow[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<HistoryRow | null>(null);

  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card shadow-soft">
        {rows.map((r) => {
          const done = r.status === "completed";
          return (
            <li key={r.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{interviewTypeLabel(r.type)}</p>
                  <Badge tone={done ? "success" : "neutral"}>{done ? "Completed" : "In progress"}</Badge>
                </div>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {r.targetTitle} · {formatDate(r.createdAt)}
                </p>
              </div>
              <div className="w-full sm:w-40">
                <p className="tnum mb-1.5 text-xs text-muted-foreground">
                  {r.answered} of {r.questionCount} answered
                </p>
                <Progress value={r.questionCount ? (r.answered / r.questionCount) * 100 : 0} label={`${r.answered} of ${r.questionCount} questions answered`} />
              </div>
              <div className="sm:w-24 sm:text-right">
                <p className="eyebrow">Overall</p>
                <p className="tnum font-serif text-2xl font-medium">{r.overallScore === null ? "—" : `${Math.round(r.overallScore)}%`}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant={done ? "outline" : "primary"}>
                  <Link href={`/interview-studio/${r.id}`}>{done ? "Review" : "Continue"}</Link>
                </Button>
                <Button size="icon" variant="ghost" aria-label={`Delete ${interviewTypeLabel(r.type)} session from ${formatDate(r.createdAt)}`} onClick={() => setPending(r)}>
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title="Delete this interview session?"
        description="The questions, your answers and the feedback for this session will be permanently removed. This cannot be undone."
        confirmLabel="Delete session"
        onConfirm={async () => {
          if (!pending) return null;
          const res = await deleteInterviewAction(pending.id);
          if (!res.ok) return res.error;
          toast.success("Interview session deleted.");
          router.refresh();
          return null;
        }}
      />
    </>
  );
}
