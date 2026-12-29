import type { Metadata } from "next";
import { CvList } from "@/components/dashboard/cv/cv-list";
import { UploadZone } from "@/components/dashboard/cv/upload-zone";
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listCvs } from "@/lib/services/cv";

export const metadata: Metadata = { title: "My CVs" };

export default async function CvsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ welcome }, cvs] = await Promise.all([searchParams, listCvs(user.id)]);
  const firstName = user.name.trim().split(/\s+/)[0];

  return (
    <>
      <PageHeader eyebrow="My CVs" title="Your CVs" description="Upload a CV, review what was extracted, and keep versions as you improve it. Your active CV is the one used for role matching and personalised assessments." />

      <div className="space-y-8">
        {welcome && cvs.length === 0 && (
          <Alert tone="success" title={`Welcome${firstName ? `, ${firstName}` : ""}. Your account is ready.`}>
            Start by uploading your CV below. You will review everything that is extracted before it is used for anything.
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{cvs.length === 0 ? "Upload your CV" : "Upload another CV"}</CardTitle>
            <CardDescription>{cvs.length === 0 ? "This is the starting point for your profile, role match and assessments." : "To add a revision of a CV you already have, use “New version” on that CV instead."}</CardDescription>
          </CardHeader>
          <CardContent>
            <UploadZone />
          </CardContent>
        </Card>

        {cvs.length > 0 && (
          <section aria-labelledby="cv-list-heading">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 id="cv-list-heading" className="display text-2xl">
                Saved CVs
              </h2>
              <p className="tnum text-sm text-muted-foreground">{cvs.length} of 10</p>
            </div>
            <CvList cvs={cvs} />
          </section>
        )}
      </div>
    </>
  );
}
