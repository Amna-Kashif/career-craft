"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, FileText, Loader2, Pencil, Trash2, Upload } from "lucide-react";
import { JobProgress } from "@/components/job-progress";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/overlay";
import { deleteCvAction, renameCvAction, retryCvParseAction, setActiveCvAction } from "@/lib/actions/cv";
import type { listCvs } from "@/lib/services/cv";
import { formatDate } from "@/lib/utils";
import { AutoRefresh, CvStatusBadge } from "./shared";
import { UploadZone } from "./upload-zone";

type CvItem = Awaited<ReturnType<typeof listCvs>>[number];

function CvCard({ cv }: { cv: CvItem }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<null | "rename" | "delete" | "upload">(null);
  const [name, setName] = useState(cv.name);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<null | "active" | "rename" | "delete" | "retry">(null);
  const [retryJob, setRetryJob] = useState<{ jobId: string; versionId: string } | null>(null);

  const latest = cv.versions[0];
  const analysed = cv.versions.find((v) => v.latestAnalysis)?.latestAnalysis ?? null;
  const hasConfirmed = cv.versions.some((v) => v.status === "confirmed");
  const inReview = cv.versions.find((v) => v.status === "review");

  const run = (kind: NonNullable<typeof busy>, fn: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string, after?: () => void) => {
    setBusy(kind);
    start(async () => {
      const res = await fn();
      setBusy(null);
      if (!res.ok) return void toast.error(res.error);
      toast.success(success);
      after?.();
      router.refresh();
    });
  };

  const retry = (versionId: string) => {
    setBusy("retry");
    start(async () => {
      const res = await retryCvParseAction(versionId);
      setBusy(null);
      if (!res.ok) return void toast.error(res.error);
      setRetryJob({ jobId: res.data.jobId, versionId });
    });
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 gap-4">
          <div className="hidden size-11 shrink-0 place-items-center rounded-md border border-border bg-muted text-primary sm:grid">
            <FileText className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 font-serif text-xl font-medium tracking-tight break-words">
                <Link href={`/dashboard/cvs/${cv.id}`} className="hover:underline">
                  {cv.name}
                </Link>
              </h3>
              {cv.isActive && <Badge tone="primary">Active</Badge>}
              {latest && <CvStatusBadge status={latest.status} />}
            </div>
            <p className="tnum mt-1 text-sm text-muted-foreground">
              {cv.versions.length} version{cv.versions.length === 1 ? "" : "s"}
              {latest ? ` · latest v${latest.versionNo}, ${formatDate(latest.createdAt)}` : ""}
            </p>
            {analysed ? (
              <dl className="tnum mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div className="flex gap-1.5">
                  <dt className="text-muted-foreground">Quality</dt>
                  <dd className="font-semibold">{Math.round(analysed.qualityScore)}</dd>
                </div>
                <div className="flex gap-1.5">
                  <dt className="text-muted-foreground">ATS estimate</dt>
                  <dd className="font-semibold">{Math.round(analysed.atsScore)}</dd>
                </div>
                {analysed.targetTitle && (
                  <div className="flex gap-1.5">
                    <dt className="text-muted-foreground">Relevance to {analysed.targetTitle}</dt>
                    <dd className="font-semibold">{Math.round(analysed.relevanceScore)}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">{hasConfirmed ? "Not analysed yet." : "Analysis runs after the extracted profile is confirmed."}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/cvs/${cv.id}`}>Open</Link>
          </Button>
          {!cv.isActive && hasConfirmed && (
            <Button size="sm" variant="outline" loading={busy === "active"} disabled={pending} onClick={() => run("active", () => setActiveCvAction(cv.id), `“${cv.name}” is now your active CV.`)}>
              <CheckCircle2 aria-hidden /> Set active
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setDialog("upload")}>
            <Upload aria-hidden /> New version
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setName(cv.name); setDialog("rename"); }}>
            <Pencil aria-hidden /> Rename
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive-soft hover:text-destructive" onClick={() => setDialog("delete")}>
            <Trash2 aria-hidden /> Delete
          </Button>
        </div>
      </div>

      {/* Per-version state that needs attention */}
      <div className="mt-4 space-y-3 empty:hidden">
        {inReview && (
          <Alert tone="warning" title={`Version ${inReview.versionNo} is waiting for your review`} action={<Button asChild size="sm"><Link href={`/dashboard/cvs/${cv.id}/review/${inReview.id}`}>Review extracted profile</Link></Button>}>
            Check what was extracted and correct anything before it is used.
          </Alert>
        )}
        {cv.versions
          .filter((v) => v.status === "failed" && retryJob?.versionId !== v.id)
          .map((v) => (
            <Alert key={v.id} tone="danger" title={`Version ${v.versionNo} could not be processed`} action={<Button size="sm" variant="outline" loading={busy === "retry"} disabled={pending} onClick={() => retry(v.id)}>Retry</Button>}>
              {v.error ?? "Something went wrong while reading this file."}
            </Alert>
          ))}
        {retryJob && (
          <JobProgress
            jobId={retryJob.jobId}
            label="Reading your CV"
            onDone={(ok) => {
              if (ok) router.push(`/dashboard/cvs/${cv.id}/review/${retryJob.versionId}`);
              else {
                setRetryJob(null);
                router.refresh();
              }
            }}
          />
        )}
        {!retryJob &&
          cv.versions
            .filter((v) => v.status === "parsing" || v.status === "uploaded")
            .map((v) => (
              <p key={v.id} role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" aria-hidden /> Version {v.versionNo} is being processed. This page updates automatically.
              </p>
            ))}
      </div>

      <Dialog open={dialog === "rename"} onOpenChange={(o) => setDialog(o ? "rename" : null)}>
        <DialogContent title="Rename CV" description="The name is only visible to you.">
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              run("rename", () => renameCvAction(cv.id, name), "CV renamed.", () => setDialog(null));
            }}
          >
            <Field label="Name" htmlFor={`rename-${cv.id}`}>
              <Input id={`rename-${cv.id}`} value={name} maxLength={80} required autoFocus onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button type="submit" loading={busy === "rename"} disabled={!name.trim() || name.trim() === cv.name}>
                Save name
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "delete"} onOpenChange={(o) => setDialog(o ? "delete" : null)}>
        <DialogContent title={`Delete “${cv.name}”?`} description="This cannot be undone.">
          <div className="space-y-5">
            <p className="text-sm text-muted-foreground">
              Deleting this CV permanently removes the uploaded file{cv.versions.length === 1 ? "" : "s"}, all {cv.versions.length} version{cv.versions.length === 1 ? "" : "s"}, the extracted profiles and every analysis report derived from it.
              {cv.isActive ? " Because this is your active CV, your confirmed profile will switch to another confirmed CV if you have one, or be cleared." : ""} Assessment results you have already earned are kept.
            </p>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Keep CV</Button>
              </DialogClose>
              <Button variant="destructive" loading={busy === "delete"} onClick={() => run("delete", () => deleteCvAction(cv.id), "CV deleted.", () => setDialog(null))}>
                Delete permanently
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "upload"} onOpenChange={(o) => setDialog(o ? "upload" : null)}>
        <DialogContent title="Upload a new version" description={`Adds version ${(cv.versions[0]?.versionNo ?? 0) + 1} to “${cv.name}”. Earlier versions are kept.`}>
          <UploadZone cvId={cv.id} />
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function CvList({ cvs }: { cvs: CvItem[] }) {
  const processing = cvs.some((cv) => cv.versions.some((v) => v.status === "parsing" || v.status === "uploaded"));
  return (
    <div className="space-y-4">
      {processing && <AutoRefresh intervalMs={3000} maxTicks={60} />}
      {cvs.map((cv) => (
        <CvCard key={cv.id} cv={cv} />
      ))}
    </div>
  );
}
