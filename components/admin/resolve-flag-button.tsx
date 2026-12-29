"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resolveFlagAction } from "@/lib/actions/admin";

export function ResolveFlagButton({ questionId }: { questionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await resolveFlagAction(questionId);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success("Flag marked as resolved.");
          router.refresh();
        } catch {
          toast.error("The request did not reach the server. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {!busy && <Check aria-hidden />} Mark resolved
    </Button>
  );
}
