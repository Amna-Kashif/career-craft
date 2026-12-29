"use client";
import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CheckCircle2, Plus, RefreshCw, Search, Target as TargetIcon, Trash2 } from "lucide-react";
import { JobProgress } from "@/components/job-progress";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Dialog, DialogClose, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlay";
import { addJobDescriptionTargetAction, addRoleTargetAction, deleteTargetAction, rematchTargetAction, setActiveTargetAction } from "@/lib/actions/targets";
import { cn, formatDate } from "@/lib/utils";

export type LibraryRole = { id: string; title: string; slug: string; description: string; industry: string };
export type TargetView = {
  id: string;
  title: string;
  source: "library" | "job_description";
  jobRoleId: string | null;
  isActive: boolean;
  createdAt: Date;
  match: { score: number; explanation: string; summary: string; computedAt: string; verifiable: boolean } | null;
};

const JD_MIN = 120;
const JD_MAX = 20000;
const MATCH_LABEL = "Comparing your CV with the role";

export function TargetsManager({ library, targets, hasConfirmedProfile }: { library: LibraryRole[]; targets: TargetView[]; hasConfirmedProfile: boolean }) {
  const router = useRouter();
  const uid = useId();
  const [query, setQuery] = useState("");
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // action key currently running
  const [job, setJob] = useState<{ jobId: string; targetId: string | null } | null>(null);
  const [jdError, setJdError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TargetView | null>(null);

  const targetedRoleIds = useMemo(() => new Set(targets.map((t) => t.jobRoleId).filter(Boolean)), [targets]);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? library.filter((r) => `${r.title} ${r.industry} ${r.description}`.toLowerCase().includes(q)) : library;
    const map = new Map<string, LibraryRole[]>();
    for (const r of filtered) map.set(r.industry, [...(map.get(r.industry) ?? []), r]);
    return [...map.entries()];
  }, [library, query]);
  const resultCount = groups.reduce((n, [, roles]) => n + roles.length, 0);

  const afterAdd = (data: { targetId: string; jobId: string | null }, title: string) => {
    toast.success(`${title} is now your active target role.`);
    if (data.jobId) setJob({ jobId: data.jobId, targetId: data.targetId });
    router.refresh();
  };

  const addRole = async (role: LibraryRole) => {
    setBusy(`role:${role.id}`);
    const res = await addRoleTargetAction(role.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    afterAdd(res.data, role.title);
  };

  const addJd = async () => {
    setJdError(null);
    const text = jd.trim();
    if (text.length < JD_MIN) return setJdError(`Paste the full job description. It needs at least ${JD_MIN} characters; you have ${text.length}.`);
    if (text.length > JD_MAX) return setJdError("That is too long. Paste only the role description and requirements.");
    setBusy("jd");
    const res = await addJobDescriptionTargetAction(text);
    setBusy(null);
    if (!res.ok) return setJdError(res.error);
    setJd("");
    afterAdd(res.data, "The role from your job description");
  };

  const setActive = async (t: TargetView) => {
    setBusy(`active:${t.id}`);
    const res = await setActiveTargetAction(t.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`${t.title} is now your active target role.`);
    if (res.data.jobId) setJob({ jobId: res.data.jobId, targetId: t.id });
    router.refresh();
  };

  const rematch = async (t: TargetView) => {
    setBusy(`match:${t.id}`);
    const res = await rematchTargetAction(t.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setJob({ jobId: res.data.jobId, targetId: t.id });
  };

  const remove = async (t: TargetView) => {
    setBusy(`delete:${t.id}`);
    const res = await deleteTargetAction(t.id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    setConfirmDelete(null);
    toast.success(`${t.title} removed.`);
    router.refresh();
  };

  const progress = (targetId: string | null) =>
    job && job.targetId === targetId ? (
      <JobProgress
        jobId={job.jobId}
        label={MATCH_LABEL}
        className="mt-4"
        onDone={(ok) => {
          if (ok) {
            setJob(null);
            toast.success("Match updated.");
          }
          router.refresh();
        }}
      />
    ) : null;

  return (
    <div className="space-y-8">
      {/* Your targets */}
      <section aria-labelledby={`${uid}-targets`}>
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 id={`${uid}-targets`} className="display text-2xl">
            Your target roles
          </h2>
          {targets.length > 0 && <p className="tnum text-sm text-muted-foreground">{targets.length} of 8</p>}
        </div>
        {/* A job whose target is not (yet) in the list still shows its progress. */}
        {job && !targets.some((t) => t.id === job.targetId) && progress(job.targetId)}
        {targets.length === 0 ? (
          <EmptyState icon={TargetIcon} title="No target role yet" description="Choose a role from the library below, or paste a job description. Your assessments and readiness score are built around it." />
        ) : (
          <ul className="space-y-4">
            {targets.map((t) => (
              <li key={t.id}>
                <Card className={cn("p-5 sm:p-6", t.isActive && "border-primary/40")}>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-xl font-medium tracking-tight break-words">{t.title}</h3>
                        {t.isActive && <Badge tone="primary">Active</Badge>}
                        <Badge tone="outline">{t.source === "library" ? "Role library" : "Job description"}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">Added {formatDate(t.createdAt)}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {!t.isActive && (
                        <Button size="sm" variant="outline" loading={busy === `active:${t.id}`} disabled={busy !== null} onClick={() => setActive(t)}>
                          {busy !== `active:${t.id}` && <CheckCircle2 aria-hidden />} Set active
                        </Button>
                      )}
                      <Button size="sm" variant="outline" loading={busy === `match:${t.id}`} disabled={busy !== null || job?.targetId === t.id || !hasConfirmedProfile} title={hasConfirmedProfile ? undefined : "Needs a confirmed CV profile"} onClick={() => rematch(t)}>
                        {busy !== `match:${t.id}` && <RefreshCw aria-hidden />} {t.match ? "Re-run match" : "Run match"}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive-soft hover:text-destructive" disabled={busy !== null} onClick={() => setConfirmDelete(t)}>
                        <Trash2 aria-hidden /> Delete
                      </Button>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-border pt-4">
                    {t.match ? (
                      <div className="flex flex-col gap-3 sm:flex-row sm:gap-6">
                        <div className="shrink-0">
                          <p className="eyebrow">CV match</p>
                          <p className="tnum mt-1 font-serif text-3xl font-medium tracking-tight">
                            {t.match.verifiable ? Math.round(t.match.score) : "—"}
                            {t.match.verifiable && <span className="text-sm text-muted-foreground"> / 100</span>}
                          </p>
                        </div>
                        <div className="min-w-0 space-y-1.5 text-sm">
                          {t.match.summary && <p>{t.match.summary}</p>}
                          <p className="text-muted-foreground">{t.match.explanation}</p>
                          <p className="text-xs text-muted-foreground">Calculated {formatDate(t.match.computedAt)} from your confirmed CV profile.</p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">{hasConfirmedProfile ? "Your CV has not been compared with this role yet. Use “Run match”." : "No match yet — it needs a confirmed CV profile to compare against."}</p>
                    )}
                    {progress(t.id)}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Add a target */}
      <Card>
        <CardHeader>
          <CardTitle>Add a target role</CardTitle>
          <CardDescription>A newly added role becomes your active target. You can switch back at any time; results for each role are kept separately.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="library">
            <TabsList aria-label="How to add a target role">
              <TabsTrigger value="library">Role library</TabsTrigger>
              <TabsTrigger value="jd">Paste a job description</TabsTrigger>
            </TabsList>

            <TabsContent value="library">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input type="search" aria-label="Search roles" placeholder="Search roles or industries" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <p className="tnum mt-2 text-xs text-muted-foreground" role="status" aria-live="polite">
                {library.length === 0 ? "" : `${resultCount} role${resultCount === 1 ? "" : "s"}${query.trim() ? ` matching “${query.trim()}”` : ""}`}
              </p>
              {library.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">The role library is empty. An administrator needs to add roles; in the meantime you can paste a job description.</p>
              ) : groups.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">No roles match that search. Try a different term, or paste a job description for a role that is not in the library.</p>
              ) : (
                <div className="mt-5 space-y-7">
                  {groups.map(([industry, roles]) => (
                    <div key={industry}>
                      <h3 className="eyebrow mb-3 border-b border-border pb-2">{industry}</h3>
                      <ul className="grid gap-3 md:grid-cols-2">
                        {roles.map((r) => {
                          const added = targetedRoleIds.has(r.id);
                          return (
                            <li key={r.id} className="flex flex-col justify-between gap-3 rounded-md border border-border p-4">
                              <div>
                                <p className="text-[15px] font-bold">{r.title}</p>
                                <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{r.description}</p>
                              </div>
                              <div>
                                {added ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                                    <Check className="size-3.5" aria-hidden /> In your target roles
                                  </span>
                                ) : (
                                  <Button size="sm" variant="outline" loading={busy === `role:${r.id}`} disabled={busy !== null} onClick={() => addRole(r)}>
                                    {busy !== `role:${r.id}` && <Plus aria-hidden />} Add as target
                                  </Button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="jd">
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addJd();
                }}
              >
                <Field label="Job description" htmlFor={`${uid}-jd`} hint={`Paste the responsibilities and requirements. ${jd.trim().length.toLocaleString()} characters (minimum ${JD_MIN}).`}>
                  <Textarea id={`${uid}-jd`} value={jd} rows={10} maxLength={JD_MAX} disabled={busy === "jd"} placeholder="Paste the full text of the job advert here" onChange={(e) => setJd(e.target.value)} />
                </Field>
                <p className="text-xs text-muted-foreground">The text is sent to the AI provider to extract the job title and requirements. Remove anything you would not want shared, such as a recruiter&apos;s contact details.</p>
                {jdError && (
                  <Alert tone="danger" title="The job description was not added">
                    {jdError}
                  </Alert>
                )}
                {busy === "jd" && (
                  <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                    Reading the job description and extracting its requirements. This can take around 20 seconds — please keep this page open.
                  </p>
                )}
                <Button type="submit" loading={busy === "jd"} disabled={busy !== null || jd.trim().length < JD_MIN}>
                  {busy === "jd" ? "Analysing…" : "Analyse and add as target"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Dialog open={confirmDelete !== null} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <DialogContent title={confirmDelete ? `Remove “${confirmDelete.title}”?` : "Remove target role"} description="This cannot be undone.">
          <div className="space-y-5">
            <p className="text-sm text-muted-foreground">
              Removing this target role also removes its assessment pathway, attempts, results, readiness history and learning roadmap.
              {confirmDelete?.source === "job_description" ? " The pasted job description is deleted too." : ""}
              {confirmDelete?.isActive ? " Because it is your active target, another of your target roles will become active if you have one." : ""}
            </p>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Keep it</Button>
              </DialogClose>
              <Button variant="destructive" loading={confirmDelete ? busy === `delete:${confirmDelete.id}` : false} onClick={() => confirmDelete && remove(confirmDelete)}>
                Remove permanently
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
