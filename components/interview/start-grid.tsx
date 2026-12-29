"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Briefcase, Code2, Compass, GraduationCap, Handshake, UsersRound, type LucideIcon } from "lucide-react";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { startInterviewAction } from "@/lib/actions/studio";
import { INTERVIEW_TYPE_LABEL, interviewTypes, type InterviewType } from "@/lib/ai/schemas";

const TYPE_INFO: Record<InterviewType, { icon: LucideIcon; description: string; questions: number }> = {
  hr: { icon: Handshake, description: "Motivation, background and fit: why this role, why now, and how you talk about your own experience.", questions: 4 },
  technical: { icon: Code2, description: "Knowledge questions on the core skills and tools the role requires, explained in your own words.", questions: 4 },
  behavioral: { icon: UsersRound, description: "Past situations told with the STAR method: what happened, what you did, and what came of it.", questions: 4 },
  role_specific: { icon: Briefcase, description: "Day-to-day responsibilities of your target role and how you would approach them.", questions: 4 },
  situational: { icon: Compass, description: "Hypothetical workplace scenarios that test judgement, priorities and communication.", questions: 4 },
  mock_final: { icon: GraduationCap, description: "A longer mixed session that combines every category, closest to a real final-round interview.", questions: 6 },
};

export function StartGrid({ targetTitle }: { targetTitle: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<InterviewType | null>(null);
  const [error, setError] = useState<{ type: InterviewType; message: string } | null>(null);

  const start = async (type: InterviewType) => {
    setBusy(type);
    setError(null);
    try {
      const res = await startInterviewAction(type);
      if (!res.ok) {
        setError({ type, message: res.error });
        setBusy(null);
        return;
      }
      router.push(`/interview-studio/${res.data.sessionId}`);
    } catch {
      setError({ type, message: "The session could not be started. Check your connection and try again." });
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <Alert
          tone="danger"
          title={`${INTERVIEW_TYPE_LABEL[error.type]} could not be started`}
          action={
            <Button size="sm" variant="outline" onClick={() => start(error.type)} disabled={busy !== null}>
              Try again
            </Button>
          }
        >
          {error.message}
        </Alert>
      )}
      {busy && (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Writing {INTERVIEW_TYPE_LABEL[busy].toLowerCase()} questions for {targetTitle}. This can take up to a minute.
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {interviewTypes.map((type) => {
          const info = TYPE_INFO[type];
          const Icon = info.icon;
          return (
            <li key={type} className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-soft">
              <div className="mb-4 flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-md border border-border bg-muted text-primary">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="eyebrow tnum">{info.questions} questions</span>
              </div>
              <h3 className="font-serif text-xl font-medium tracking-tight">{INTERVIEW_TYPE_LABEL[type]}</h3>
              <p className="mt-1.5 flex-1 text-sm text-muted-foreground">{info.description}</p>
              <Button className="mt-5 self-start" variant={type === "mock_final" ? "primary" : "outline"} onClick={() => start(type)} loading={busy === type} disabled={busy !== null}>
                {busy === type ? "Preparing questions" : "Start session"}
                {busy !== type && <ArrowRight aria-hidden />}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
