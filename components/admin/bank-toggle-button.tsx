"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setBankQuestionActiveAction } from "@/lib/actions/admin-bank";

/** Activates or deactivates one bank question and refreshes the page data. */
export function BankToggleButton({ id, active, variant = "ghost" }: { id: string; active: boolean; variant?: "ghost" | "outline" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant={variant}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await setBankQuestionActiveAction(id, !active);
          if (!res.ok) toast.error(res.error);
          else {
            toast.success(active ? "Question deactivated. It will no longer be served." : "Question activated.");
            router.refresh();
          }
        } catch {
          toast.error("The request did not reach the server. Check your connection and try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {active ? "Deactivate" : "Activate"}
    </Button>
  );
}
