import type { Metadata } from "next";
import { GenerationRulesForm, UsageLimitsForm } from "@/components/admin/settings-forms";
import { SectionTitle } from "@/components/admin/table";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Question generation" };

export default async function AdminGenerationPage() {
  await requireAdmin();
  const [rules, limits] = await Promise.all([getSetting("generationRules"), getSetting("usageLimits")]);
  return (
    <>
      <PageHeader eyebrow="Administration" title="Question generation" description="Rules that keep generated questions fresh and correct, and the daily limits that keep AI usage under control." />
      <div className="max-w-4xl space-y-10">
        <section>
          <SectionTitle title="Generation rules" description="Applied every time an assessment or practice set is generated." />
          <GenerationRulesForm initial={{ ...rules }} />
        </section>
        <section>
          <SectionTitle title="Usage limits" description="Per-user daily allowances for features that call the AI provider." />
          <UsageLimitsForm initial={{ ...limits }} />
        </section>
      </div>
    </>
  );
}
