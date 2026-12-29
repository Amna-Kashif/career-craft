"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dumbbell } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { startBankPracticeAction } from "@/lib/actions/assessments";

/** Starts a 10-question set on one topic (or a whole category when no topic is given). Same server action as the setup form. */
export function TopicPracticeButton({ categorySlug, subcategorySlug, label, size = "sm", variant = "outline" }: { categorySlug: string; subcategorySlug: string | null; label: string } & Pick<ButtonProps, "size" | "variant">) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          const res = await startBankPracticeAction(
            subcategorySlug ? { mode: "subcategory", categorySlug, subcategorySlug, levels: [], count: 10, timed: false } : { mode: "category", categorySlug, levels: [], count: 10, timed: false },
          );
          if (res.ok) {
            if (res.data.note) toast.message(res.data.note);
            if (res.data.shortBy > 0) toast.message("Fewer questions than requested were available for this topic.");
            router.push(`/assessments/${res.data.attemptId}`);
            return;
          }
          toast.error(res.error);
        } catch {
          toast.error("We could not reach the server. Check your connection and try again.");
        }
        setLoading(false);
      }}
    >
      <Dumbbell aria-hidden /> Practice<span className="sr-only"> {label}</span>
    </Button>
  );
}

type Scope = { mode: "category" | "subcategory" | "random" | "weak"; categorySlug?: string; subcategorySlug?: string; levels: (1 | 2 | 3)[]; count: number; timed: boolean };

/** Starts a new set with the same settings as a finished one. The server draws different questions where the bank has them. */
export function RepeatPracticeButton({ scope }: { scope: Scope }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      variant="secondary"
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          const res = await startBankPracticeAction(scope);
          if (res.ok) {
            if (res.data.note) toast.message(res.data.note);
            if (res.data.shortBy > 0) toast.message("Fewer questions than requested were available for this selection.");
            router.push(`/assessments/${res.data.attemptId}`);
            return;
          }
          toast.error(res.error);
        } catch {
          toast.error("We could not reach the server. Check your connection and try again.");
        }
        setLoading(false);
      }}
    >
      <Dumbbell aria-hidden /> Practise again with new questions
    </Button>
  );
}
