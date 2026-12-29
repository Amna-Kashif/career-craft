import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { CvStudio, type StudioVersion } from "@/components/cv-studio/studio";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listCvs } from "@/lib/services/cv";
import { getActiveTarget } from "@/lib/services/targets";

export const metadata: Metadata = { title: "CV Improvement Studio" };

export default async function CvStudioPage({ searchParams }: { searchParams: Promise<{ version?: string | string[] }> }) {
  const user = await requireOnboardedUser();
  const { version } = await searchParams;
  const [cvs, target] = await Promise.all([listCvs(user.id), getActiveTarget(user.id)]);

  const versions: StudioVersion[] = cvs.flatMap((cv) =>
    cv.versions.filter((v) => v.status === "confirmed").map((v) => ({ id: v.id, cvId: cv.id, cvName: cv.name, versionNo: v.versionNo, source: v.source, isActiveCv: cv.isActive })),
  );
  const requested = typeof version === "string" ? versions.find((v) => v.id === version) : undefined;
  const hasUnconfirmed = cvs.some((cv) => cv.versions.length > 0);

  return (
    <>
      <PageHeader
        eyebrow="Practice"
        title="CV Improvement Studio"
        description="Get wording suggestions for a confirmed CV version, decide on each one, and save the accepted changes as a new version you can export."
      />
      {versions.length ? (
        // listCvs orders the active CV first and versions newest first, so versions[0] is the sensible default.
        <CvStudio key={requested?.id ?? "default"} versions={versions} initialVersionId={(requested ?? versions[0]).id} targetTitle={target?.title ?? null} />
      ) : (
        <EmptyState
          icon={FileText}
          title={hasUnconfirmed ? "Confirm a CV first" : "Upload a CV first"}
          description={
            hasUnconfirmed
              ? "The studio works from the profile you have reviewed and confirmed, so that every suggestion is based on facts you approved. Review your uploaded CV to continue."
              : "The studio suggests improvements to a CV you have uploaded and confirmed. Upload one to get started."
          }
          action={
            <Button asChild>
              <Link href="/dashboard/cvs">Go to My CVs</Link>
            </Button>
          }
        />
      )}
    </>
  );
}
