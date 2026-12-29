import type { Metadata } from "next";
import { ScoringForm } from "@/components/admin/settings-forms";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { DEFAULT_SETTINGS } from "@/lib/db/seed-data";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Scoring weights" };

export default async function AdminScoringPage() {
  await requireAdmin();
  const weights = await getSetting("scoringWeights");
  return (
    <>
      <PageHeader eyebrow="Administration" title="Scoring weights" description="How much each component contributes to a user's overall readiness score. Set a weight to 0 to exclude that component." />
      <div className="max-w-3xl">
        <ScoringForm initial={{ ...weights }} defaults={{ ...DEFAULT_SETTINGS.scoringWeights }} />
      </div>
    </>
  );
}
