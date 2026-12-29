"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, ShieldCheck } from "lucide-react";
import { JobProgress } from "@/components/job-progress";
import { Button } from "@/components/ui/button";
import { Alert, Progress } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/form";
import { cn } from "@/lib/utils";

const ACK_KEY = "careercraft.cv-privacy-ack";
const MAX_MB = 5;
const ACCEPT = [".pdf", ".docx"];

export const CV_PRIVACY_NOTICE = "Your CV is stored privately. Contact details such as email, phone and links are removed before the text is sent to the AI provider for analysis. You can delete a CV and everything derived from it at any time.";

type Phase = { kind: "idle" } | { kind: "uploading"; percent: number; name: string } | { kind: "processing"; jobId: string; cvId: string; versionId: string };

function validate(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPT.includes(ext)) return `“${file.name}” is not a PDF or DOCX file. Export your CV as PDF or Word (.docx) and try again.`;
  if (file.size === 0) return "That file is empty. Choose a different file.";
  if (file.size > MAX_MB * 1024 * 1024) return `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The maximum size is ${MAX_MB} MB.`;
  return null;
}

/** Privacy notice + acknowledgement, drag-and-drop upload with real transfer progress, then server-side job progress. */
export function UploadZone({ cvId, className }: { cvId?: string; className?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const ackId = useId();
  const [acked, setAcked] = useState<boolean | null>(null); // null until localStorage is read
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stored = false;
    try {
      stored = window.localStorage.getItem(ACK_KEY) === "1";
    } catch {
      /* storage unavailable: ask each time */
    }
    // Reads browser storage, which is unavailable during server rendering.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAcked(stored);
    return () => xhrRef.current?.abort();
  }, []);

  const setAck = (v: boolean) => {
    setAcked(v);
    try {
      if (v) window.localStorage.setItem(ACK_KEY, "1");
      else window.localStorage.removeItem(ACK_KEY);
    } catch {
      /* ignore */
    }
  };

  const busy = phase.kind !== "idle";
  const ready = acked === true && !busy;

  const upload = (file: File) => {
    setError(null);
    if (!acked) return setError("Please confirm you have read the privacy notice before uploading.");
    const problem = validate(file);
    if (problem) return setError(problem);

    const form = new FormData();
    form.append("file", file);
    if (cvId) form.append("cvId", cvId);
    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open("POST", "/api/cv/upload");
    xhr.responseType = "text";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setPhase({ kind: "uploading", percent: Math.round((e.loaded / e.total) * 100), name: file.name });
    };
    xhr.onerror = () => {
      setPhase({ kind: "idle" });
      setError("The upload was interrupted. Check your connection and try again.");
    };
    xhr.onabort = () => setPhase({ kind: "idle" });
    xhr.onload = () => {
      let json: { ok: boolean; error?: string; data?: { cvId: string; versionId: string; jobId: string } } | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        json = null;
      }
      if (json?.ok && json.data) {
        setPhase({ kind: "processing", ...json.data });
      } else {
        setPhase({ kind: "idle" });
        setError(json?.error ?? (xhr.status === 413 ? `That file is larger than ${MAX_MB} MB.` : "The upload failed. Please try again."));
      }
    };
    setPhase({ kind: "uploading", percent: 0, name: file.name });
    xhr.send(form);
  };

  const onFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (files.length > 1) return setError("Upload one file at a time.");
    upload(files[0]);
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div className="rounded-md border border-border bg-muted/50 p-4">
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="font-semibold">Before you upload</p>
            <p className="mt-1 text-muted-foreground">{CV_PRIVACY_NOTICE}</p>
            <label htmlFor={ackId} className="mt-3 flex items-start gap-2.5 font-medium">
              <Checkbox id={ackId} className="mt-0.5" checked={acked === true} disabled={acked === null || busy} onChange={(e) => setAck(e.target.checked)} />
              <span>I have read this and want to upload my CV.</span>
            </label>
          </div>
        </div>
      </div>

      {phase.kind === "idle" && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (ready) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (acked === false) return setError("Please confirm you have read the privacy notice before uploading.");
            if (ready) onFiles(e.dataTransfer.files);
          }}
          className={cn("rounded-lg border border-dashed p-8 text-center transition-colors sm:p-10", dragging ? "border-primary bg-accent" : "border-input bg-card", !ready && "opacity-70")}
        >
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-md border border-border bg-muted text-primary">
            <FileUp className="size-5" aria-hidden />
          </div>
          <p className="font-serif text-xl font-medium tracking-tight">{cvId ? "Upload a new version" : "Drop your CV here"}</p>
          <p className="mt-1.5 text-sm text-muted-foreground">PDF or DOCX, up to {MAX_MB} MB. Text-based files work best.</p>
          <input ref={inputRef} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = "";
          }} />
          <Button className="mt-5" disabled={!ready} onClick={() => inputRef.current?.click()}>
            Choose file
          </Button>
          {acked === false && <p className="mt-3 text-xs text-muted-foreground">Tick the box above to enable uploading.</p>}
        </div>
      )}

      {phase.kind === "uploading" && (
        <div role="status" aria-live="polite" className="rounded-md border border-border bg-card p-4">
          <div className="mb-2.5 flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">Uploading {phase.name}</span>
            <span className="tnum text-xs text-muted-foreground">{phase.percent}%</span>
          </div>
          <Progress value={phase.percent} label="Upload progress" />
          <div className="mt-3 text-right">
            <Button size="sm" variant="ghost" onClick={() => xhrRef.current?.abort()}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {phase.kind === "processing" && (
        <JobProgress
          jobId={phase.jobId}
          label="Reading your CV"
          onDone={(ok) => {
            if (ok) router.push(`/dashboard/cvs/${phase.cvId}/review/${phase.versionId}`);
            else {
              setFailed(true);
              router.refresh();
            }
          }}
        />
      )}
      {phase.kind === "processing" && !failed && <p className="text-xs text-muted-foreground">You can leave this page; processing continues and the CV will appear in your list.</p>}
      {phase.kind === "processing" && failed && (
        <Button
          variant="outline"
          onClick={() => {
            setFailed(false);
            setPhase({ kind: "idle" });
          }}
        >
          Upload a different file
        </Button>
      )}

      {error && (
        <Alert tone="danger" title="Upload not started">
          {error}
        </Alert>
      )}
    </div>
  );
}
