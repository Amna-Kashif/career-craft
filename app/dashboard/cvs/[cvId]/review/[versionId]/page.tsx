import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { ReviewForm } from "@/components/dashboard/cv/review-form";
import { AutoRefresh } from "@/components/dashboard/cv/shared";
import { RetryParseButton } from "@/components/dashboard/cv/version-actions";
import { Button } from "@/components/ui/button";
import { Alert, Card, PageHeader } from "@/components/ui/card";
import { emptyCvProfile } from "@/lib/ai/schemas";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getOwnedVersion } from "@/lib/services/cv";
import { listTargets } from "@/lib/services/targets";

export const metadata: Metadata = { title: "Review extracted profile" };

export default async function ReviewPage({ params }: { params: Promise<{ cvId: string; versionId: string }> }) {
  const user = await requireOnboardedUser();
  const { cvId, versionId } = await params;
  const version = await getOwnedVersion(user.id, versionId);
  if (!version || version.cvId !== cvId) notFound();

  const back = (
    <Link href={`/dashboard/cvs/${cvId}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> Back to CV
    </Link>
  );

  if (version.status === "parsing" || version.status === "uploaded") {
    return (
      <>
        {back}
        <PageHeader eyebrow={`Version ${version.versionNo}`} title="Reading your CV" description="The text is being extracted and structured. This usually takes under a minute." />
        <AutoRefresh intervalMs={2000} />
        <Card className="p-6" role="status" aria-live="polite">
          <div className="flex items-center gap-3 text-sm font-semibold">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
            {version.status === "uploaded" ? "Queued for processing" : "Extracting and structuring your CV"}
          </div>
          <div className="skeleton mt-4 h-1.5 w-full" aria-hidden />
          <p className="mt-4 text-sm text-muted-foreground">This page checks for the result every two seconds and opens the review form when it is ready. You can leave and come back; nothing is lost.</p>
        </Card>
      </>
    );
  }

  if (version.status === "failed") {
    return (
      <>
        {back}
        <PageHeader eyebrow={`Version ${version.versionNo}`} title="This CV could not be processed" />
        <Alert tone="danger" title="Processing failed">
          {version.error ?? "Something went wrong while reading this file."}
        </Alert>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <RetryParseButton cvId={cvId} versionId={version.id} />
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/cvs">Upload a different file</Link>
          </Button>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Scanned or image-only PDFs, password-protected files and heavily designed layouts are the most common causes. Exporting your CV as a text-based PDF or DOCX usually fixes it.</p>
      </>
    );
  }

  const targets = await listTargets(user.id);
  const initial = version.confirmed ?? version.parsed ?? emptyCvProfile;

  return (
    <>
      {back}
      <PageHeader
        eyebrow={`Version ${version.versionNo}${version.fileName ? ` · ${version.fileName}` : ""}`}
        title={version.status === "confirmed" ? "Edit your confirmed profile" : "Review your extracted profile"}
        description="This is what was read from your CV. Check each section, fix anything that is wrong, and add anything that was missed."
      />
      <Alert tone="info" title="Nothing here was invented" className="mb-6">
        Only information found in your document is shown; sections with nothing found are left empty rather than filled in, and empty sections are fine. Please correct anything that is wrong before confirming — extraction can misread dates, titles and layouts.
      </Alert>
      <ReviewForm cvId={cvId} versionId={version.id} initial={initial} alreadyConfirmed={version.status === "confirmed"} hasTarget={targets.length > 0} />
    </>
  );
}
