"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileDown, RefreshCw, Trash2 } from "lucide-react";
import { JobProgress } from "@/components/job-progress";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/overlay";
import { analyzeCvAction, deleteCvVersionAction, retryCvParseAction } from "@/lib/actions/cv";
import type { CvStatus } from "./shared";

/** Queues an AI analysis for a confirmed version and shows real job progress. */
export function AnalyzeButton({ versionId, label = "Re-analyse", variant = "outline", size = "sm" }: { versionId: string; label?: string; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const start = async () => {
    setLoading(true);
    const res = await analyzeCvAction(versionId);
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    setJobId(res.data.jobId);
  };
  return (
    <>
      <Button size={size} variant={variant} loading={loading} disabled={Boolean(jobId)} onClick={start}>
        {!loading && <RefreshCw aria-hidden />} {label}
      </Button>
      {jobId && (
        <JobProgress
          jobId={jobId}
          label="CV analysis"
          className="basis-full"
          onRetry={() => {
            setJobId(null);
            void start();
          }}
          onDone={(ok) => {
            if (!ok) return;
            setJobId(null);
            toast.success("Analysis complete.");
            router.push(`?v=${versionId}`, { scroll: false });
            router.refresh();
          }}
        />
      )}
    </>
  );
}

export function RetryParseButton({ cvId, versionId }: { cvId: string; versionId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const start = async () => {
    setLoading(true);
    const res = await retryCvParseAction(versionId);
    setLoading(false);
    if (!res.ok) return void toast.error(res.error);
    setJobId(res.data.jobId);
  };
  return (
    <>
      <Button size="sm" variant="outline" loading={loading} disabled={Boolean(jobId)} onClick={start}>
        {!loading && <RefreshCw aria-hidden />} Retry
      </Button>
      {jobId && (
        <JobProgress
          jobId={jobId}
          label="Reading your CV"
          className="basis-full"
          onDone={(ok) => {
            if (ok) router.push(`/dashboard/cvs/${cvId}/review/${versionId}`);
            else {
              setJobId(null);
              router.refresh();
            }
          }}
        />
      )}
    </>
  );
}

export function VersionActions({ cvId, version, isOnlyVersion }: { cvId: string; version: { id: string; versionNo: number; status: CvStatus; hasFile: boolean; hasProfile: boolean }; isOnlyVersion: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    setDeleting(true);
    const res = await deleteCvVersionAction(version.id);
    setDeleting(false);
    if (!res.ok) return void toast.error(res.error);
    setOpen(false);
    toast.success(isOnlyVersion ? "CV deleted." : `Version ${version.versionNo} deleted.`);
    if (isOnlyVersion) router.push("/dashboard/cvs");
    else {
      router.push(`/dashboard/cvs/${cvId}`);
      router.refresh();
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {version.status === "review" && (
        <Button asChild size="sm">
          <Link href={`/dashboard/cvs/${cvId}/review/${version.id}`}>Review extracted profile</Link>
        </Button>
      )}
      {version.status === "confirmed" && (
        <Button asChild size="sm" variant="outline">
          <Link href={`/dashboard/cvs/${cvId}/review/${version.id}`}>Edit profile</Link>
        </Button>
      )}
      {version.status === "failed" && <RetryParseButton cvId={cvId} versionId={version.id} />}
      {version.hasFile && (
        <Button asChild size="sm" variant="ghost">
          <a href={`/api/cv/${version.id}?format=original`} download>
            <Download aria-hidden /> Original
          </a>
        </Button>
      )}
      {version.hasProfile && (
        <Button asChild size="sm" variant="ghost">
          <a href={`/api/cv/${version.id}?format=pdf`} download>
            <FileDown aria-hidden /> Export PDF
          </a>
        </Button>
      )}
      {version.status === "confirmed" && <AnalyzeButton versionId={version.id} variant="ghost" />}
      <Dialog open={open} onOpenChange={setOpen}>
        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive-soft hover:text-destructive" onClick={() => setOpen(true)}>
          <Trash2 aria-hidden /> Delete
        </Button>
        <DialogContent title={isOnlyVersion ? "Delete this CV?" : `Delete version ${version.versionNo}?`} description="This cannot be undone.">
          <div className="space-y-5">
            <p className="text-sm text-muted-foreground">
              {isOnlyVersion
                ? "This is the only version, so the whole CV will be removed: the uploaded file, the extracted profile and every analysis report."
                : "The uploaded file for this version, its extracted profile and its analysis reports will be permanently removed. Other versions are kept."}
            </p>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button variant="destructive" loading={deleting} onClick={remove}>
                Delete permanently
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
