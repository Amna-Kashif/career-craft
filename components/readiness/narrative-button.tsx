"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { generateReportAction } from "@/lib/actions/assessments";

/** Asks the server to write the narrative from the user's actual scores. Errors (e.g. AI not configured) are shown with a retry. */
export function NarrativeButton({ hasNarrative, disabledReason }: { hasNarrative: boolean; disabledReason: string | null }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await generateReportAction();
      if (res.ok) {
        toast.success(hasNarrative ? "Narrative refreshed from your latest results." : "Report narrative written.");
        router.refresh();
      } else setError(res.error);
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    }
    setLoading(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={run} loading={loading} disabled={Boolean(disabledReason)} variant={hasNarrative ? "outline" : "primary"} aria-describedby={disabledReason ? "narrative-disabled-reason" : undefined}>
          {hasNarrative ? <RefreshCw aria-hidden /> : <ScrollText aria-hidden />}
          {loading ? "Writing…" : hasNarrative ? "Refresh narrative" : "Generate report narrative"}
        </Button>
        {disabledReason && (
          <p id="narrative-disabled-reason" className="text-sm text-muted-foreground">
            {disabledReason}
          </p>
        )}
      </div>
      {error && (
        <Alert
          tone="danger"
          title="The narrative could not be written"
          action={
            <Button size="sm" variant="outline" onClick={run} loading={loading}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}
    </div>
  );
}
