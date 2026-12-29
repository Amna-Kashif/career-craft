import Link from "next/link";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/logo";
import { requireOnboardedUser } from "@/lib/auth/session";

/** Distraction-free shell for taking an assessment and reading its results: no sidebar, no notifications. */
export default async function AssessmentLayout({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser();
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background">
      <a href="#assessment-main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-lift">
        Skip to content
      </a>
      <header className="no-print border-b border-border bg-card">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/dashboard" aria-label="CareerCraft AI dashboard" className="rounded-sm">
            <Logo className="[&_svg]:size-7" />
          </Link>
          <Link href="/dashboard/assessments" className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">
            <LogOut className="size-4" aria-hidden /> Exit to pathway
          </Link>
        </div>
      </header>
      <main id="assessment-main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
