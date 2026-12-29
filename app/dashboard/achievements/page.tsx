import type { Metadata } from "next";
import Link from "next/link";
import { Award, CalendarCheck, Flag, Layers, Lock, Mic, Puzzle, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, EmptyState, PageHeader, Progress } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getAchievements } from "@/lib/services/dashboard";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Achievements" };

const ICONS: Record<string, LucideIcon> = { award: Award, "calendar-check": CalendarCheck, flag: Flag, layers: Layers, mic: Mic, puzzle: Puzzle, target: Target, "trending-up": TrendingUp };

export default async function AchievementsPage() {
  const user = await requireOnboardedUser();
  const all = await getAchievements(user.id);
  const earned = all.filter((a) => a.awardedAt).sort((a, b) => b.awardedAt!.getTime() - a.awardedAt!.getTime());
  const locked = all.filter((a) => !a.awardedAt);

  return (
    <>
      <PageHeader eyebrow="Achievements" title="Progress markers" description="Milestones you reach while preparing. Each one is awarded from recorded activity, with the evidence shown." />

      {all.length === 0 ? (
        <EmptyState icon={Award} title="No achievements are configured" description="Achievements have not been set up on this installation yet. Your assessment progress is still tracked." action={<Button asChild><Link href="/dashboard/assessments">Open assessments</Link></Button>} />
      ) : (
        <div className="space-y-8">
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
            <p className="tnum shrink-0 font-serif text-4xl font-medium tracking-tight">
              {earned.length}
              <span className="text-lg text-muted-foreground"> / {all.length}</span>
            </p>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{earned.length === 0 ? "Nothing earned yet" : earned.length === all.length ? "Every marker earned" : "Earned so far"}</p>
              <Progress value={(earned.length / all.length) * 100} tone="gold" label="Achievements earned" className="mt-2" />
            </div>
          </div>

          <Alert tone="info" title="What these are">
            These are progress markers inside CareerCraft AI, not professional certifications. They are not credentials and should not be presented to employers as qualifications.
          </Alert>

          <section aria-labelledby="earned-heading">
            <h2 id="earned-heading" className="display mb-4 text-2xl">
              Earned
            </h2>
            {earned.length === 0 ? (
              <EmptyState icon={Award} title="Your first marker is close" description="Achievements are awarded automatically as you confirm your profile, complete assessments and follow your roadmap. The criteria for each are listed below." action={<Button asChild><Link href="/dashboard">See your next step</Link></Button>} className="py-10" />
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {earned.map((a) => {
                  const Icon = ICONS[a.icon] ?? Award;
                  return (
                    <li key={a.id} className="flex flex-col rounded-lg border border-gold/40 bg-card p-5 shadow-soft">
                      <div className="flex items-start justify-between gap-3">
                        <div className="grid size-11 place-items-center rounded-md border border-gold/40 bg-gold-soft text-gold">
                          <Icon className="size-5" aria-hidden />
                        </div>
                        <Badge tone="gold">Earned</Badge>
                      </div>
                      <h3 className="mt-4 font-serif text-xl font-medium tracking-tight">{a.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>
                      <dl className="mt-4 space-y-2 border-t border-border pt-3 text-sm">
                        <div className="flex gap-2">
                          <dt className="w-20 shrink-0 text-muted-foreground">Awarded</dt>
                          <dd className="tnum font-semibold">{formatDate(a.awardedAt)}</dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="w-20 shrink-0 text-muted-foreground">Evidence</dt>
                          <dd>{a.evidence || a.criteria}</dd>
                        </div>
                      </dl>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {locked.length > 0 && (
            <section aria-labelledby="locked-heading">
              <h2 id="locked-heading" className="display mb-4 text-2xl">
                Still to earn
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {locked.map((a) => {
                  const Icon = ICONS[a.icon] ?? Award;
                  return (
                    <li key={a.id} className={cn("flex flex-col rounded-lg border border-dashed border-border bg-muted/40 p-5")}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="grid size-11 place-items-center rounded-md border border-border bg-muted text-muted-foreground">
                          <Icon className="size-5" aria-hidden />
                        </div>
                        <Badge tone="neutral">
                          <Lock className="size-3" aria-hidden /> Locked
                        </Badge>
                      </div>
                      <h3 className="mt-4 font-serif text-xl font-medium tracking-tight text-muted-foreground">{a.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>
                      <p className="mt-4 border-t border-border pt-3 text-sm">
                        <span className="font-semibold">How to earn it: </span>
                        <span className="text-muted-foreground">{a.criteria}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
