"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { startPracticeAction, startStageAction } from "@/lib/actions/assessments";

type Common = Pick<ButtonProps, "variant" | "size" | "className"> & { children: React.ReactNode };

/** Creates (or resumes) a stage attempt on the server, then opens the assessment. Locking is enforced server-side. */
export function StartStageButton({ assessmentId, children, ...rest }: Common & { assessmentId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      {...rest}
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          const res = await startStageAction(assessmentId);
          if (res.ok) {
            const cov = "coverage" in res.data ? res.data.coverage : null;
            if (cov && cov.unmappedRequirements.length > 0) toast.message(`Not covered by the question bank yet, so not assessed here: ${cov.unmappedRequirements.join(", ")}.`);
            if (cov && cov.repeated > 0) toast.message("Some questions were seen recently because the bank has few unused ones for your role.");
            return router.push(`/assessments/${res.data.attemptId}`);
          }
          toast.error(res.error);
        } catch {
          toast.error("We could not reach the server. Check your connection and try again.");
        }
        setLoading(false);
      }}
    >
      {children}
    </Button>
  );
}

export function StartPracticeButton({ competency, children, ...rest }: Common & { competency: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      {...rest}
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          const res = await startPracticeAction(competency);
          if (res.ok) return router.push(`/assessments/${res.data.attemptId}`);
          toast.error(res.error);
        } catch {
          toast.error("We could not reach the server. Check your connection and try again.");
        }
        setLoading(false);
      }}
    >
      {children}
    </Button>
  );
}
