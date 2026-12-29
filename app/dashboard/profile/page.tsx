import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { ProfileForm } from "@/components/dashboard/profile/profile-form";
import { Recommendations, type RecommendationView } from "@/components/dashboard/profile/recommendations";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listCvs } from "@/lib/services/cv";
import { getCareerProfile } from "@/lib/services/dashboard";
import { getRoleLibrary, listTargets } from "@/lib/services/targets";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Career Profile" };

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <li key={i} className="rounded-sm border border-border bg-muted px-2 py-0.5 text-xs font-medium">
          {s}
        </li>
      ))}
    </ul>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="eyebrow mb-2">{title}</h3>
      {children}
    </div>
  );
}

const range = (a: string, b: string) => [a, b].filter(Boolean).join(" – ");

export default async function ProfilePage() {
  const user = await requireOnboardedUser();
  const [profile, library, targets, cvs] = await Promise.all([getCareerProfile(user.id), getRoleLibrary(), listTargets(user.id), listCvs(user.id)]);

  const cp = profile.confirmedProfile;
  const activeCv = cvs.find((c) => c.isActive) ?? null;
  const confirmedVersion = activeCv?.versions.find((v) => v.status === "confirmed") ?? null;
  const reviewHref = activeCv && confirmedVersion ? `/dashboard/cvs/${activeCv.id}/review/${confirmedVersion.id}` : "/dashboard/cvs";

  const targetRoleIds = new Set(targets.map((t) => t.jobRoleId).filter(Boolean));
  const recommendations: RecommendationView[] = (profile.recommendations?.items ?? []).map((r) => {
    const role = library.find((l) => l.slug === r.roleSlug) ?? null;
    return {
      roleSlug: r.roleSlug,
      roleId: role?.id ?? null,
      title: role?.title ?? r.roleSlug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      industry: role?.industry ?? null,
      why: r.why,
      transferableSkills: r.transferableSkills,
      gaps: r.gaps,
      preparationEffort: r.preparationEffort,
      estimatedWeeks: r.estimatedWeeks,
      isTarget: role ? targetRoleIds.has(role.id) : false,
    };
  });
  const industries = [...new Set(library.map((l) => l.industry))];

  return (
    <>
      <PageHeader eyebrow="Career Profile" title="Your career profile" description="These details shape the difficulty, language and pacing of everything generated for you. Your CV-derived profile is shown below and edited from the CV review screen." />

      <div className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>About you</CardTitle>
            <CardDescription>Signed in as {user.email}.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm
              industries={industries}
              initial={{
                name: user.name,
                educationLevel: profile.educationLevel ?? "",
                experienceLevel: profile.experienceLevel ?? "",
                currentField: profile.currentField ?? "",
                targetRoleText: profile.targetRoleText ?? "",
                preferredIndustry: profile.preferredIndustry ?? "",
                language: profile.language,
                objective: profile.objective ?? "",
                interests: profile.interests ?? "",
                studyHoursPerWeek: profile.studyHoursPerWeek,
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Confirmed CV profile</CardTitle>
              <CardDescription>{cp ? `From ${activeCv ? `“${activeCv.name}”` : "your active CV"}${profile.profileConfirmedAt ? `, confirmed ${formatDate(profile.profileConfirmedAt)}` : ""}. Read-only here.` : "The profile you confirm from your CV appears here."}</CardDescription>
            </div>
            {cp && (
              <Button asChild variant="outline" size="sm">
                <Link href={reviewHref}>Review or edit</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!cp ? (
              <EmptyState icon={FileText} title="No confirmed profile yet" description="Upload a CV and confirm what was extracted. Nothing from a CV is used until you have reviewed it." action={<Button asChild><Link href="/dashboard/cvs">Open My CVs</Link></Button>} className="py-10" />
            ) : (
              <div className="space-y-6">
                {cp.summary && (
                  <Block title="Summary">
                    <p className="text-sm">{cp.summary}</p>
                  </Block>
                )}
                <div className="grid gap-6 md:grid-cols-2">
                  <Block title={`Experience (${cp.experience.length})`}>
                    {cp.experience.length === 0 ? (
                      <p className="text-sm text-muted-foreground">None listed.</p>
                    ) : (
                      <ul className="space-y-3 text-sm">
                        {cp.experience.map((e, i) => (
                          <li key={i}>
                            <p className="font-semibold">{[e.title, e.organization].filter(Boolean).join(" · ") || "Untitled role"}</p>
                            <p className="text-xs text-muted-foreground">
                              <span className="capitalize">{e.kind}</span>
                              {range(e.startDate, e.endDate) ? ` · ${range(e.startDate, e.endDate)}` : ""}
                              {e.bullets.length > 0 ? ` · ${e.bullets.length} bullet${e.bullets.length === 1 ? "" : "s"}` : ""}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Block>
                  <Block title={`Education (${cp.education.length})`}>
                    {cp.education.length === 0 ? (
                      <p className="text-sm text-muted-foreground">None listed.</p>
                    ) : (
                      <ul className="space-y-3 text-sm">
                        {cp.education.map((e, i) => (
                          <li key={i}>
                            <p className="font-semibold">{[e.degree, e.field].filter(Boolean).join(", ") || e.institution || "Untitled entry"}</p>
                            <p className="text-xs text-muted-foreground">{[e.degree || e.field ? e.institution : "", range(e.startDate, e.endDate)].filter(Boolean).join(" · ")}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Block>
                </div>
                {(
                  [
                    ["Technical skills", cp.technicalSkills],
                    ["Tools", cp.tools],
                    ["Soft skills", cp.softSkills],
                    ["Languages", cp.languages],
                  ] as const
                ).map(([title, items]) => (
                  <Block key={title} title={`${title} (${items.length})`}>
                    {items.length > 0 ? <Chips items={[...items]} /> : <p className="text-sm text-muted-foreground">None listed.</p>}
                  </Block>
                ))}
                <div className="grid gap-6 md:grid-cols-3">
                  <Block title={`Certifications (${cp.certifications.length})`}>
                    {cp.certifications.length === 0 ? <p className="text-sm text-muted-foreground">None listed.</p> : <ul className="space-y-1.5 text-sm">{cp.certifications.map((c, i) => <li key={i}>{c.name}{c.issuer ? <span className="text-muted-foreground"> · {c.issuer}</span> : null}</li>)}</ul>}
                  </Block>
                  <Block title={`Projects (${cp.projects.length})`}>
                    {cp.projects.length === 0 ? <p className="text-sm text-muted-foreground">None listed.</p> : <ul className="space-y-1.5 text-sm">{cp.projects.map((x, i) => <li key={i}>{x.name || "Untitled project"}</li>)}</ul>}
                  </Block>
                  <Block title={`Achievements (${cp.achievements.length})`}>
                    {cp.achievements.length === 0 ? <p className="text-sm text-muted-foreground">None listed.</p> : <ul className="space-y-1.5 text-sm">{cp.achievements.map((a, i) => <li key={i}>{a}</li>)}</ul>}
                  </Block>
                </div>
                <p className="text-xs text-muted-foreground">Skills listed on a CV are claims. They are recorded as such and only counted as demonstrated once an assessment measures them.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Career role recommendations</CardTitle>
            <CardDescription>Roles from the library that fit your background, with the reasons and what you would need to prepare.</CardDescription>
          </CardHeader>
          <CardContent>
            <Recommendations items={recommendations} generatedAt={profile.recommendations?.generatedAt ?? null} hasConfirmedProfile={Boolean(cp)} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
