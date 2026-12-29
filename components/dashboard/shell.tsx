"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  Bell,
  BookOpenCheck,
  ClipboardCheck,
  Dumbbell,
  FileText,
  Gauge,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  MessagesSquare,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Radar,
  Settings,
  ShieldCheck,
  Target,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-provider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/overlay";
import { authClient } from "@/lib/auth/client";
import { cn, initials } from "@/lib/utils";

type Item = { href: string; label: string; icon: LucideIcon; exact?: boolean };

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/dashboard/cvs", label: "My CVs", icon: FileText },
      { href: "/dashboard/profile", label: "Career Profile", icon: UserRound },
      { href: "/dashboard/targets", label: "Target Roles", icon: Target },
    ],
  },
  {
    label: "Readiness",
    items: [
      { href: "/dashboard/assessments", label: "Assessments", icon: ClipboardCheck },
      { href: "/dashboard/readiness", label: "Readiness Report", icon: Gauge },
      { href: "/dashboard/skill-gaps", label: "Skill Gap Analysis", icon: Radar },
      { href: "/dashboard/roadmap", label: "Learning Roadmap", icon: Map },
    ],
  },
  {
    label: "Practice",
    items: [
      { href: "/interview-studio", label: "Interview Studio", icon: Mic },
      { href: "/dashboard/practice", label: "Practice Center", icon: Dumbbell },
      { href: "/dashboard/coach", label: "AI Career Coach", icon: MessagesSquare },
      { href: "/dashboard/cv-studio", label: "CV Improvement Studio", icon: PenLine },
    ],
  },
  {
    label: "Progress",
    items: [
      { href: "/dashboard/analytics", label: "Progress Analytics", icon: BarChart3 },
      { href: "/dashboard/achievements", label: "Achievements", icon: Award },
      { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
      { href: "/dashboard/settings", label: "Settings", icon: Settings },
    ],
  },
];

function NavList({ collapsed, unread, onNavigate }: { collapsed: boolean; unread: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Dashboard" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {GROUPS.map((g) => (
        <div key={g.label}>
          {!collapsed && <p className="mb-1.5 px-2.5 text-[10px] font-bold tracking-[0.16em] text-sidebar-muted uppercase">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(`${it.href}/`);
              const Icon = it.icon;
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? it.label : undefined}
                    className={cn(
                      "group relative flex h-9 items-center gap-3 rounded-md px-2.5 text-[13.5px] font-medium transition-colors",
                      collapsed && "justify-center px-0",
                      active ? "bg-sidebar-active text-white" : "text-sidebar-foreground/80 hover:bg-white/5 hover:text-white",
                    )}
                  >
                    {active && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-gold" />}
                    <Icon className="size-[17px] shrink-0" aria-hidden />
                    {!collapsed && <span className="truncate">{it.label}</span>}
                    {it.href === "/dashboard/notifications" && unread > 0 && (
                      <span className={cn("tnum rounded-sm bg-gold px-1.5 text-[10px] leading-4 font-bold text-[#202823]", collapsed ? "absolute top-1 right-1" : "ml-auto")}>{unread > 99 ? "99+" : unread}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function DashboardShell({ user, unread, targetTitle, children }: { user: { name: string; email: string; role: "user" | "admin" }; unread: number; targetTitle: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    // Restores the saved sidebar state from browser storage (unavailable during server rendering).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(window.localStorage.getItem("cc.sidebar") === "collapsed");
  }, []);
  // Close the mobile drawer whenever the route changes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMobileOpen(false), [pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      window.localStorage.setItem("cc.sidebar", c ? "open" : "collapsed");
      return !c;
    });
  };
  const signOut = async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <div className="flex min-h-dvh bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-lift">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className={cn("no-print sticky top-0 hidden h-dvh shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex", collapsed ? "w-[68px]" : "w-[252px]")}>
        <div className={cn("flex h-16 items-center border-b border-white/10 px-4", collapsed && "justify-center px-0")}>
          <Link href="/dashboard" aria-label="CareerCraft AI overview">
            {collapsed ? <LogoMark inverted /> : <Logo inverted />}
          </Link>
        </div>
        <NavList collapsed={collapsed} unread={unread} />
        <div className="border-t border-white/10 p-3">
          <button type="button" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className={cn("flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-[13px] text-sidebar-muted hover:bg-white/5 hover:text-white", collapsed && "justify-center px-0")}>
            {collapsed ? <PanelLeftOpen className="size-[17px]" /> : <PanelLeftClose className="size-[17px]" />}
            {!collapsed && "Collapse"}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-[#0e1a16]/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-sidebar text-sidebar-foreground shadow-lift">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <Logo inverted />
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="grid size-9 place-items-center rounded-md hover:bg-white/10">
                <X className="size-4" />
              </button>
            </div>
            <NavList collapsed={false} unread={unread} onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6 lg:px-10">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" className="grid size-9 place-items-center rounded-md hover:bg-accent lg:hidden">
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            {targetTitle ? (
              <Link href="/dashboard/targets" className="inline-flex max-w-full items-center gap-2 text-sm hover:underline">
                <span className="eyebrow hidden sm:inline">Target role</span>
                <span className="truncate font-semibold">{targetTitle}</span>
              </Link>
            ) : (
              <Link href="/dashboard/targets" className="text-sm font-semibold text-primary hover:underline">
                Choose a target role
              </Link>
            )}
          </div>
          <ThemeToggle />
          <Link href="/dashboard/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Bell className="size-4" />
            {unread > 0 && <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-gold ring-2 ring-background" />}
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger className="grid size-9 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground" aria-label="Account menu">
              {initials(user.name) || "U"}
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>
                <span className="block text-sm font-semibold text-foreground">{user.name}</span>
                <span className="block truncate">{user.email}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push("/dashboard/profile")}>
                <UserRound /> Career Profile
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => router.push("/dashboard/settings")}>
                <Settings /> Settings
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => router.push("/dashboard/roadmap")}>
                <BookOpenCheck /> Learning Roadmap
              </DropdownMenuItem>
              {user.role === "admin" && (
                <DropdownMenuItem onSelect={() => router.push("/admin")}>
                  <ShieldCheck /> Admin dashboard
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={signOut}>
                <LogOut /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 animate-fade-up px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
