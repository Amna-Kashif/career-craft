import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileSearch, PenLine } from "lucide-react";
import { CompareAnalyses, type ComparableAnalysis } from "@/components/dashboard/cv/compare";
import { AutoRefresh, CvStatusBadge } from "@/components/dashboard/cv/shared";
import { AnalyzeButton, VersionActions } from "@/components/dashboard/cv/version-actions";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, Progress } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getCvDetail } from "@/lib/services/cv";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "CV details" };

function formatBytes(n: number | null) {
  if (!n) return null;
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function ScoreCard({ label, note, score, reason, lead }: { label: string; note?: string; score: number; reason: string; lead?: boolean }) {
  return (
    <div className={cn("rounded-md border border-border p-4", lead && "bg-accent/50 sm:col-span-2")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="eyebrow">
          {label}
          {note && <span className="ml-1.5 tracking-normal normal-case">({note})</span>}
        </p>
        <p className={cn("tnum font-serif font-medium tracking-tight", lead ? "text-4xl" : "text-2xl")}>
          {Math.round(score)}
          <span className="text-sm text-muted-foreground"> / 100</span>
        </p>
      </div>
      <Progress value={score} label={label} className="mt-3" />
      {reason && <p className="mt-3 text-sm text-muted-foreground">{reason}</p>}
    </div>
  );
}

function ListBlock({ title, items, empty, chips }: { title: string; items: string[]; empty: string; chips?: boolean }) {
  return (
    <div>
      <h3 className="eyebrow mb-3">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : chips ? (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((s, i) => (
            <li key={i} className="rounded-sm border border-border bg-muted px-2 py-1 text-xs font-medium">
              {s}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((s, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" aria-hidden />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function CvDetailPage({ params, searchParams }: { params: Promise<{ cvId: string }>; searchParams: Promise<{ v?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ cvId }, { v }] = await Promise.all([params, searchParams]);
  const cv = await getCvDetail(user.id, cvId);
  if (!cv) notFound();

  const selected = cv.versions.find((x) => x.id === v) ?? cv.versions.find((x) => x.status === "confirmed") ?? cv.versions[0];
  const analysis = selected?.analyses[0] ?? null;
  const report = analysis?.report ?? null;
  const processing = cv.versions.some((x) => x.status === "parsing" || x.status === "uploaded");

  const history = cv.versions.flatMap((ver) => ver.analyses.map((a) => ({ ...a, versionNo: ver.versionNo }))).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const comparable: ComparableAnalysis[] = history.map((a) => ({
    id: a.id,
    label: `v${a.versionNo} · ${formatDateTime(a.createdAt)}${a.targetTitle ? ` · ${a.targetTitle}` : ""}`,
    scores: { quality: a.report.quality.score, ats: a.report.ats.score, relevance: a.report.roleRelevance.score, experience: a.report.experienceRelevance.score, education: a.report.educationRelevance.score },
  }));

  return (
    <>
      {processing && <AutoRefresh intervalMs={3000} maxTicks={60} />}
      <Link href="/dashboard/cvs" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> My CVs
      </Link>
      <PageHeader
        eyebrow={cv.isActive ? "Active CV" : "CV"}
        title={cv.name}
        description={`${cv.versions.length} version${cv.versions.length === 1 ? "" : "s"} · added ${formatDate(cv.createdAt)}`}
        actions={
          selected?.status === "confirmed" ? (
            <Button asChild variant="outline">
              <Link href={`/dashboard/cv-studio?version=${selected.id}`}>
                <PenLine aria-hidden /> Improve in CV Studio
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="space-y-8">
        {/* Versions */}
        <Card>
          <CardHeader>
            <CardTitle>Versions</CardTitle>
            <CardDescription>Select a version to see its analysis report below.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 sm:px-0">
            <ul className="divide-y divide-border border-t border-border">
              {cv.versions.map((ver) => {
                const isSelected = ver.id === selected?.id;
                const size = formatBytes(ver.sizeBytes);
                return (
                  <li key={ver.id} className={cn("px-5 py-4 sm:px-6", isSelected && "bg-accent/40")}>
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/dashboard/cvs/${cv.id}?v=${ver.id}`} scroll={false} aria-current={isSelected ? "true" : undefined} className="tnum font-serif text-lg font-medium hover:underline">
                            Version {ver.versionNo}
                          </Link>
                          <Badge tone="outline">{ver.source === "studio" ? "CV Studio" : "Upload"}</Badge>
                          <CvStatusBadge status={ver.status} />
                          {isSelected && <span className="text-xs font-semibold text-primary">Showing report</span>}
                        </div>
                        <p className="tnum mt-1 truncate text-sm text-muted-foreground">
                          {formatDateTime(ver.createdAt)}
                          {ver.fileName ? ` · ${ver.fileName}` : ver.source === "studio" ? " · Saved from the CV Improvement Studio" : ""}
                          {size ? ` · ${size}` : ""}
                          {ver.analyses.length > 0 ? ` · ${ver.analyses.length} report${ver.analyses.length === 1 ? "" : "s"}` : ""}
                        </p>
                        {ver.status === "failed" && <p className="mt-1.5 text-sm text-destructive">{ver.error ?? "This file could not be processed."}</p>}
                        {(ver.status === "parsing" || ver.status === "uploaded") && <p className="mt-1.5 text-sm text-muted-foreground">Being processed. This page updates automatically.</p>}
                      </div>
                      <VersionActions cvId={cv.id} isOnlyVersion={cv.versions.length === 1} version={{ id: ver.id, versionNo: ver.versionNo, status: ver.status, hasFile: Boolean(ver.storageKey), hasProfile: Boolean(ver.confirmed ?? ver.parsed) }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        {/* Latest report for the selected version */}
        <section aria-labelledby="report-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Analysis report</p>
              <h2 id="report-heading" className="display mt-2 text-2xl">
                Version {selected?.versionNo}
                {analysis?.targetTitle ? ` against ${analysis.targetTitle}` : ""}
              </h2>
              {analysis && <p className="mt-1 text-sm text-muted-foreground">Generated {formatDateTime(analysis.createdAt)}</p>}
            </div>
          </div>

          {!selected ? null : report && analysis ? (
            <>
              <Alert tone="info" title="CV quality is not the same as demonstrated skill">
                These scores describe the document, not your proven ability. Assessments measure skill.
              </Alert>
              <div className="grid gap-4 sm:grid-cols-2">
                <ScoreCard lead label="Overall CV quality" score={report.quality.score} reason={report.quality.reason} />
                <ScoreCard label="ATS compatibility" note="estimate" score={report.ats.score} reason={report.ats.reason} />
                {analysis.targetTitle ? (
                  <ScoreCard label="Role relevance" score={report.roleRelevance.score} reason={report.roleRelevance.reason} />
                ) : (
                  <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                    <p className="eyebrow mb-2">Role relevance</p>
                    This report was generated without a target role, so relevance could not be judged. <Link href="/dashboard/targets" className="font-semibold text-primary underline">Choose a target role</Link>, then re-analyse.
                  </div>
                )}
                <ScoreCard label="Experience relevance" score={report.experienceRelevance.score} reason={report.experienceRelevance.reason} />
                <ScoreCard label="Education relevance" score={report.educationRelevance.score} reason={report.educationRelevance.reason} />
              </div>
              <p className="text-xs text-muted-foreground">The ATS figure is an estimate of how reliably automated screening software can read this document. Real applicant tracking systems differ, and no score can promise an interview.</p>

              <Card>
                <CardContent className="grid gap-8 pt-5 sm:pt-6 md:grid-cols-2">
                  <ListBlock title="Strengths" items={report.strengths} empty="No specific strengths were identified." />
                  <ListBlock title="Weaknesses" items={report.weaknesses} empty="No specific weaknesses were identified." />
                  <ListBlock title="Missing skills" items={report.missingSkills} empty="No missing skills were identified for this role." chips />
                  <ListBlock title="Missing keywords" items={report.missingKeywords} empty="No missing keywords were identified." chips />
                  <ListBlock title="Formatting recommendations" items={report.formattingRecommendations} empty="No formatting changes were recommended." />
                  <ListBlock title="Actionable suggestions" items={report.improvementSuggestions} empty="No further suggestions." />
                </CardContent>
              </Card>
              <p className="text-sm text-muted-foreground">
                A skill listed as missing from the CV is not evidence that you lack it. Only add skills and keywords that are true for you; the{" "}
                <Link href={`/dashboard/cv-studio?version=${selected.id}`} className="font-semibold text-primary underline">
                  CV Improvement Studio
                </Link>{" "}
                helps you rewrite without inventing experience.
              </p>
            </>
          ) : selected.status === "confirmed" ? (
            <EmptyState
              icon={FileSearch}
              title="No analysis report for this version yet"
              description="An analysis is queued automatically when a profile is confirmed. If it has not appeared after a minute, or the AI service was unavailable, run it now."
              action={<AnalyzeButton versionId={selected.id} label="Analyse this version" variant="primary" size="md" />}
            />
          ) : (
            <EmptyState
              icon={FileSearch}
              title={selected.status === "failed" ? "This version could not be processed" : selected.status === "review" ? "Confirm the extracted profile first" : "This version is still being processed"}
              description={selected.status === "failed" ? (selected.error ?? "Retry processing from the versions list above, or upload the file again.") : selected.status === "review" ? "The analysis uses the profile you have reviewed and confirmed, never the raw extraction." : "The analysis becomes available once the file has been read and you have confirmed the extracted profile."}
              action={
                selected.status === "review" ? (
                  <Button asChild>
                    <Link href={`/dashboard/cvs/${cv.id}/review/${selected.id}`}>Review extracted profile</Link>
                  </Button>
                ) : undefined
              }
            />
          )}
        </section>

        {/* History */}
        {history.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Report history</CardTitle>
              <CardDescription>Every analysis stored for this CV, newest first.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left">
                      {["Date", "Version", "Target role", "Quality", "ATS est.", "Relevance"].map((h, i) => (
                        <th key={h} scope="col" className={cn("eyebrow py-2.5 font-bold", i > 2 ? "pl-3 text-right" : "pr-3")}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tnum divide-y divide-border">
                    {history.map((a) => (
                      <tr key={a.id} className={cn(a.id === analysis?.id && "bg-accent/40")}>
                        <td className="py-3 pr-3 whitespace-nowrap">{formatDateTime(a.createdAt)}</td>
                        <td className="py-3 pr-3">
                          <Link href={`/dashboard/cvs/${cv.id}?v=${a.cvVersionId}`} scroll={false} className="font-semibold text-primary hover:underline">
                            v{a.versionNo}
                          </Link>
                        </td>
                        <td className="py-3 pr-3 text-muted-foreground">{a.targetTitle ?? "No target role"}</td>
                        <td className="py-3 pl-3 text-right font-semibold">{Math.round(a.qualityScore)}</td>
                        <td className="py-3 pl-3 text-right font-semibold">{Math.round(a.atsScore)}</td>
                        <td className="py-3 pl-3 text-right font-semibold">{a.targetTitle ? Math.round(a.relevanceScore) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Compare */}
        <Card>
          <CardHeader>
            <CardTitle>Compare reports</CardTitle>
            <CardDescription>Pick any two analyses of this CV to see the scores side by side.</CardDescription>
          </CardHeader>
          <CardContent>
            {comparable.length >= 2 ? (
              <CompareAnalyses analyses={comparable} />
            ) : (
              <p className="text-sm text-muted-foreground">Comparison needs at least two analysis reports. Upload a new version or save one from the CV Improvement Studio, or re-analyse after changing your target role.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
