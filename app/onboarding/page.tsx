import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-provider";
import { OnboardingWizard, SignOutLink } from "@/components/forms/onboarding-wizard";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { careerProfiles } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Set up your profile" };

export default async function OnboardingPage() {
  const user = await requireUser();
  if (user.onboarded) redirect("/dashboard");

  const [profile] = await db
    .select({
      educationLevel: careerProfiles.educationLevel,
      experienceLevel: careerProfiles.experienceLevel,
      currentField: careerProfiles.currentField,
      targetRoleText: careerProfiles.targetRoleText,
      preferredIndustry: careerProfiles.preferredIndustry,
      language: careerProfiles.language,
      objective: careerProfiles.objective,
    })
    .from(careerProfiles)
    .where(eq(careerProfiles.userId, user.id))
    .limit(1);

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-5 sm:px-8">
          <Logo />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <SignOutLink />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <OnboardingWizard
          initial={{
            name: user.name ?? "",
            educationLevel: profile?.educationLevel ?? "",
            experienceLevel: profile?.experienceLevel ?? "",
            currentField: profile?.currentField ?? "",
            targetRoleText: profile?.targetRoleText ?? "",
            preferredIndustry: profile?.preferredIndustry ?? "",
            language: profile?.language ?? "English",
            objective: profile?.objective ?? "",
          }}
        />
      </main>
    </div>
  );
}
