"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Badge, type BadgeTone } from "@/components/ui/card";

export type CvStatus = "uploaded" | "parsing" | "review" | "confirmed" | "failed";

const STATUS: Record<CvStatus, { label: string; tone: BadgeTone }> = {
  uploaded: { label: "Queued", tone: "neutral" },
  parsing: { label: "Processing", tone: "neutral" },
  review: { label: "Needs review", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
};

export function CvStatusBadge({ status }: { status: CvStatus }) {
  const s = STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}


/** Re-fetches the current server-rendered route while background work is in progress. Stops after `maxTicks`. */
export function AutoRefresh({ intervalMs = 2000, maxTicks = 150 }: { intervalMs?: number; maxTicks?: number }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      if (++n > maxTicks) return clearInterval(t);
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => clearInterval(t);
  }, [router, intervalMs, maxTicks]);
  return null;
}
