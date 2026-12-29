"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, LogOut } from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { cn } from "@/lib/utils";

const NAV: { href: string; label: string; exact?: boolean }[] = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/roles", label: "Role library" },
  { href: "/admin/question-bank", label: "Question bank" },
  { href: "/admin/stages", label: "Stages" },
  { href: "/admin/scoring", label: "Scoring" },
  { href: "/admin/generation", label: "Generation" },
  { href: "/admin/questions", label: "Flagged questions" },
  { href: "/admin/disputes", label: "Disputes" },
  { href: "/admin/ai", label: "AI" },
  { href: "/admin/errors", label: "Errors" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/audit", label: "Audit log" },
];

export function AdminShell({ admin, badges, children }: { admin: { name: string; email: string }; badges: { disputes: number; flagged: number }; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const count: Record<string, number> = { "/admin/disputes": badges.disputes, "/admin/questions": badges.flagged };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/");
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-lift">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1320px] items-center gap-3 px-4 sm:px-6">
          <Link href="/admin" aria-label="CareerCraft AI administration" className="flex items-center gap-3">
            <Logo compact className="sm:hidden" />
            <Logo className="hidden sm:inline-flex" />
            <span className="rounded-sm border border-gold/40 bg-gold-soft px-2 py-0.5 text-[11px] font-bold tracking-[0.14em] text-gold uppercase">Admin</span>
          </Link>
          <div className="flex-1" />
          <span className="hidden max-w-56 truncate text-xs text-muted-foreground md:block" title={admin.email}>
            {admin.name}
          </span>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard">
              <ArrowLeft aria-hidden /> <span className="hidden sm:inline">Back to dashboard</span>
              <span className="sm:hidden">Dashboard</span>
            </Link>
          </Button>
          <ThemeToggle />
          <Button variant="outline" size="sm" onClick={signOut} loading={signingOut}>
            {!signingOut && <LogOut aria-hidden />} <span className="hidden sm:inline">Sign out</span>
            <span className="sr-only sm:hidden">Sign out</span>
          </Button>
        </div>
        <nav aria-label="Administration" className="mx-auto w-full max-w-[1320px] overflow-x-auto px-4 sm:px-6">
          <ul className="flex gap-5">
            {NAV.map((item) => {
              const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const n = count[item.href] ?? 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "-mb-px flex items-center gap-1.5 border-b-2 pt-1 pb-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors",
                      active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                    {n > 0 && (
                      <span className="tnum rounded-sm bg-gold px-1.5 text-[10px] leading-4 font-bold text-[#202823]">
                        {n > 99 ? "99+" : n}
                        <span className="sr-only"> open</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main id="admin-main" className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
