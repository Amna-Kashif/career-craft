import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Layers } from "lucide-react";
import { StageEditor } from "@/components/admin/stage-editor";
import { Alert, EmptyState, PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { assessmentStages } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Assessment stages" };

export default async function AdminStagesPage() {
  await requireAdmin();
  const stages = await db.select().from(assessmentStages).orderBy(asc(assessmentStages.position));

  return (
    <>
      <PageHeader eyebrow="Administration" title="Assessment stages" description="Configure each stage of the readiness pathway: what it covers, how many questions it asks, and what it takes to pass." />
      <Alert className="mb-6">Changes apply to attempts started after saving. Attempts that are already generated or in progress keep the pass mark, time limit and questions they were created with.</Alert>
      {stages.length === 0 ? (
        <EmptyState icon={Layers} title="No stages found" description="The stage templates are created by the database seed. Run the seed script (npm run db:seed) and reload this page." />
      ) : (
        <div className="space-y-6">
          {stages.map((s) => (
            <StageEditor
              key={s.id}
              stage={{
                id: s.id,
                key: s.key,
                position: s.position,
                title: s.title,
                description: s.description,
                objectives: s.objectives,
                passingScore: s.passingScore,
                minEssentialScore: s.minEssentialScore,
                questionCount: s.questionCount,
                timeLimitMinutes: s.timeLimitMinutes,
                baseDifficulty: s.baseDifficulty,
                questionMix: s.questionMix,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
