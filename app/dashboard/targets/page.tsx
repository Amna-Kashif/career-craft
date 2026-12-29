import type { Metadata } from "next";
import Link from "next/link";
import { TargetsManager, type TargetView } from "@/components/dashboard/targets/targets-manager";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader, type BadgeTone } from "@/components/ui/card";
import type { MatchStatus } from "@/lib/ai/schemas";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getCareerProfile } from "@/lib/services/dashboard";
import { getRoleLibrary, listTargets } from "@/lib/services/targets";

export const metadata: Metadata = { title: "Target Roles" };

const STATUS: Record<MatchStatus, { label: string; tone: BadgeTone }> = {
  matched: { label: "Matched", tone: "success" },
  partial: { label: "Partially matched", tone: "warning" },
  missing: { label: "Missing", tone: "danger" },
  not_verifiable: { label: "Not verifiable from CV", tone: "neutral" },
};
const ORDER: MatchStatus[] = ["missing", "partial", "matched", "not_verifiable"];

export default async function TargetsPage() {
  const user = await requireOnboardedUser();
  const [targets, library, profile] = await Promise.all([listTargets(user.id), getRoleLibrary(), getCareerProfile(user.id)]);
  const hasProfile = Boolean(profile.confirmedProfile);
  const active = targets.find((t) => t.isActive) ?? null;

  const views: TargetView[] = targets.map((t) => ({
    id: t.id,
    title: t.title,
    source: t.jobDescriptionId ? "job_description" : "library",
    jobRoleId: t.jobRoleId,
    isActive: t.isActive,
    createdAt: t.createdAt,
    match: t.match ? { score: t.match.score, explanation: t.match.explanation, summary: t.match.summary, computedAt: t.match.computedAt, verifiable: t.match.items.some((i) => i.status !== "not_verifiable") } : null,
  }));

  const items = active?.match ? [...active.match.items].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || Number(b.importance === "required") - Number(a.importance === "required")) : [];
  const counts = ORDER.map((s) => ({ status: s, n: items.filter((i) => i.status === s).length }));

  return (
    <>
      <PageHeader eyebrow="Target Roles" title="The role you are preparing for" description="Your CV is compared with the role's requirements, and your assessment pathway is built around them. You can track several roles; one is active at a time." />

      <div className="space-y-8">
        {!hasProfile && (
          <Alert tone="warning" title="The CV match needs a confirmed profile" action={<Button asChild size="sm"><Link href="/dashboard/cvs">Open My CVs</Link></Button>}>
            You can choose a target role now, but comparing your CV with it only happens once you have uploaded a CV and confirmed the extracted profile.
          </Alert>
        )}

        <TargetsManager library={library} targets={views} hasConfirmedProfile={hasProfile} />

        {active && (
          <Card>
            <CardHeader>
              <p className="eyebrow">Requirement-by-requirement match</p>
              <CardTitle className="font-serif text-xl font-medium">{active.title}</CardTitle>
              <CardDescription>How each requirement of your active target role compares with your confirmed CV profile.</CardDescription>
            </CardHeader>
            <CardContent>
              {!active.match ? (
                <p className="text-sm text-muted-foreground">
                  {hasProfile ? "This role has not been compared with your CV yet. Use “Run match” on the role above." : "There is nothing to compare yet. Upload a CV and confirm your profile, then run the match."}
                </p>
              ) : (
                <>
                  <Alert tone="info" className="mb-5">
                    A requirement missing from your CV is not proof you lack the skill — assessments measure that.
                  </Alert>
                  <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                    {counts.map((c) => (
                      <li key={c.status} className="flex items-center gap-2">
                        <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                        <span className="tnum font-semibold">{c.n}</span>
                      </li>
                    ))}
                  </ul>
                  {items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">The match returned no requirement details. Re-run the match.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-sm">
                        <caption className="sr-only">Requirements of {active.title} compared with your CV</caption>
                        <thead>
                          <tr className="border-b border-border text-left">
                            <th scope="col" className="eyebrow w-[30%] py-2.5 pr-4 font-bold">
                              Requirement
                            </th>
                            <th scope="col" className="eyebrow w-[22%] py-2.5 pr-4 font-bold">
                              Status
                            </th>
                            <th scope="col" className="eyebrow py-2.5 font-bold">
                              Evidence from your CV
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {items.map((i) => (
                            <tr key={i.requirementId} className="align-top">
                              <th scope="row" className="py-3.5 pr-4 text-left font-normal">
                                <span className="font-semibold">{i.name}</span>
                                <span className="mt-0.5 block text-xs text-muted-foreground capitalize">
                                  {i.importance} {i.kind}
                                </span>
                              </th>
                              <td className="py-3.5 pr-4">
                                <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                              </td>
                              <td className="py-3.5 text-muted-foreground">{i.evidence || (i.status === "not_verifiable" ? "A CV cannot show this either way." : "Nothing in the CV refers to this.")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                    <p className="text-sm text-muted-foreground">The match contributes the “CV relevance” part of your readiness. Everything else comes from assessments.</p>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/dashboard/assessments">Open assessments</Link>
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
