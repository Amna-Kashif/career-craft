import type { Metadata } from "next";
import { NoTargetState } from "@/components/no-target";
import { RoadmapGenerator } from "@/components/roadmap/roadmap-generator";
import { RoadmapView, type RoadmapTask } from "@/components/roadmap/roadmap-view";
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getCareerProfile } from "@/lib/services/dashboard";
import { getSkillMatrix } from "@/lib/services/readiness";
import { getActiveRoadmap } from "@/lib/services/roadmap";
import { getActiveTarget } from "@/lib/services/targets";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Learning Roadmap" };

export default async function RoadmapPage() {
  const user = await requireOnboardedUser();
  const target = await getActiveTarget(user.id);
  if (!target) {
    return (
      <>
        <PageHeader eyebrow="Learning roadmap" title="Your learning roadmap" description="A week-by-week plan built around your measured skill gaps." />
        <NoTargetState purpose="A roadmap is planned around the requirements of a specific role." />
      </>
    );
  }

  const [roadmap, profile, matrix] = await Promise.all([getActiveRoadmap(user.id, target.id), getCareerProfile(user.id), getSkillMatrix(user.id, target.id)]);
  const defaultHours = roadmap?.hoursPerWeek ?? profile?.studyHoursPerWeek ?? 6;
  const catalogueNote = "Only verified resources from the platform catalogue are linked. Tasks without a link have no verified resource yet; links are never invented.";

  if (!roadmap) {
    const hasRequirements = (matrix?.rows.length ?? 0) > 0;
    return (
      <>
        <PageHeader eyebrow="Learning roadmap" title="Your learning roadmap" description={`A week-by-week plan for ${target.title}, built around your measured skill gaps and the time you can give each week.`} />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Build your roadmap</CardTitle>
              <CardDescription>Choose how many hours you can realistically study each week. You can change this later and rebuild the plan.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-4">
              {!hasRequirements && (
                <Alert tone="warning" title="This role has no requirements to plan around yet">
                  The roadmap is built from the role’s skill and tool requirements. Review your target role before building a plan.
                </Alert>
              )}
              {hasRequirements && !matrix?.hasEvidence && (
                <Alert tone="info" title="No assessment evidence yet">
                  You can build a roadmap now from the role’s requirements and your CV match. It becomes more precise after your first graded assessment, when it can be updated around measured gaps.
                </Alert>
              )}
              <RoadmapGenerator defaultHours={defaultHours} mode="create" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>What you will get</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3 text-sm text-muted-foreground">
                {[
                  "Weeks of focused learning sized to your study hours, with a theme and milestone for each week.",
                  "Practice sets and revision tasks, prioritising essential skills and topics with the largest measured gaps.",
                  "An interview rehearsal and your next assessment, placed after the learning weeks.",
                  "Built instantly from your measured results and study hours, with no waiting for AI. Mini-assessments link to practice sets from the question bank.",
                  "Automatic adjustment: tasks on skills you later demonstrate are marked as no longer needed.",
                ].map((t) => (
                  <li key={t} className="flex gap-2.5">
                    <span className="mt-2 size-1 shrink-0 rounded-full bg-gold" aria-hidden />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">{catalogueNote}</p>
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  const tasks: RoadmapTask[] = roadmap.tasks.map((t) => ({
    id: t.id,
    week: t.week,
    title: t.title,
    description: t.description,
    type: t.type,
    competency: t.competency,
    estimatedMinutes: t.estimatedMinutes,
    status: t.status,
    resource: t.resource && t.resource.verified && /^https?:\/\//i.test(t.resource.url) ? { title: t.resource.title, url: t.resource.url, provider: t.resource.provider } : null,
  }));

  return (
    <>
      <PageHeader eyebrow="Learning roadmap" title={`Roadmap for ${target.title}`} description={`Created ${formatDate(roadmap.createdAt)} for ${roadmap.hoursPerWeek} study hours per week.`} />

      {roadmap.staleReason && (
        <Alert tone="warning" title="Your roadmap can be updated" className="mb-6">
          <p>{roadmap.staleReason}</p>
          <p className="mt-1">Updating rebuilds the plan around your latest results. Tasks you have completed stay in your history.</p>
          <div className="mt-4 text-foreground">
            <RoadmapGenerator defaultHours={defaultHours} mode="update" />
          </div>
        </Alert>
      )}

      {roadmap.summary && (
        <Card className="mb-6">
          <CardContent className="p-5 sm:p-6">
            <p className="eyebrow mb-2">Plan summary</p>
            <p className="max-w-3xl text-[15px] leading-relaxed whitespace-pre-wrap">{roadmap.summary}</p>
          </CardContent>
        </Card>
      )}

      {tasks.length === 0 ? (
        <Alert tone="warning" title="This roadmap has no tasks">
          The plan was saved without any tasks. Use “Update roadmap” below to rebuild it.
        </Alert>
      ) : (
        <RoadmapView key={roadmap.id} tasks={tasks} weekThemes={roadmap.weekThemes} hoursPerWeek={roadmap.hoursPerWeek} />
      )}

      <p className="mt-6 text-xs text-muted-foreground">{catalogueNote} Time figures are estimates.</p>

      {!roadmap.staleReason && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Change your pace or rebuild</CardTitle>
            <CardDescription>Rebuild the plan for a different number of weekly hours. Completed tasks stay in your history; the current plan is archived.</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <RoadmapGenerator defaultHours={defaultHours} mode="update" />
          </CardContent>
        </Card>
      )}
    </>
  );
}
