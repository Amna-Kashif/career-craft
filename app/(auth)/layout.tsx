import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-provider";
import { getSessionUser } from "@/lib/auth/session";

const POINTS = [
  { n: "01", text: "Your CV becomes a structured profile that you review and confirm." },
  { n: "02", text: "Six assessment stages test what you can demonstrate for a specific role." },
  { n: "03", text: "A readiness report and roadmap show what to work on next." },
];

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside aria-label="About CareerCraft AI" className="hidden flex-col justify-between bg-[#183D35] p-12 text-[#F7F5EF] lg:flex xl:p-16">
        <Link href="/" aria-label="CareerCraft AI home" className="self-start rounded-md">
          <Logo inverted />
        </Link>
        <div className="max-w-md">
          <p className="text-[11px] font-bold tracking-[0.16em] text-[#A8B9A5] uppercase">Build skills. Prove readiness. Get hired.</p>
          <p className="display mt-5 text-[40px] text-balance xl:text-5xl">An honest measure of where you stand.</p>
          <p className="mt-5 text-[15px] leading-relaxed text-[#F7F5EF]/75">
            CareerCraft AI compares your CV with the role you want, tests the skills behind it, and tells you plainly what is strong and what is missing.
          </p>
          <ol className="mt-10 border-t border-[#F7F5EF]/15">
            {POINTS.map((p) => (
              <li key={p.n} className="flex gap-5 border-b border-[#F7F5EF]/15 py-4 text-sm leading-relaxed text-[#F7F5EF]/85">
                <span className="tnum font-serif text-base text-[#B59152]">{p.n}</span>
                {p.text}
              </li>
            ))}
          </ol>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-[#F7F5EF]/60">Readiness scores are educational estimates, not guarantees of employment.</p>
      </aside>

      <div className="flex min-w-0 flex-col bg-background">
        <header className="flex items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/" aria-label="CareerCraft AI home" className="rounded-md lg:invisible">
            <Logo />
          </Link>
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
          <div className="animate-fade-up w-full max-w-[420px]">{children}</div>
        </main>
        <p className="px-5 pb-6 text-center text-xs text-muted-foreground sm:px-8 lg:hidden">Build skills. Prove readiness. Get hired.</p>
      </div>
    </div>
  );
}
