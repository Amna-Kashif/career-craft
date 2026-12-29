import Link from "next/link";
import { Logo } from "@/components/logo";
import { NAV_LINKS } from "./nav";

const MORE_LINKS = [
  { href: "#cv-analysis", label: "CV analysis" },
  { href: "#readiness-reports", label: "Readiness reports" },
  { href: "#roadmaps", label: "Learning roadmaps" },
  { href: "#faq", label: "FAQ" },
];

export function SiteFooter({ signedIn }: { signedIn: boolean }) {
  const linkClass = "text-sm text-[#F7F5EF]/75 underline-offset-4 transition-colors hover:text-[#F7F5EF] hover:underline";
  const headingClass = "text-[11px] font-bold tracking-[0.16em] text-[#A8B9A5] uppercase";
  return (
    <footer className="bg-[#183D35] text-[#F7F5EF]">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo inverted />
            <p className="mt-5 max-w-xs font-serif text-xl leading-snug text-[#F7F5EF]">Build skills. Prove readiness. Get hired.</p>
          </div>
          <nav aria-label="Footer: product">
            <h2 className={headingClass}>Product</h2>
            <ul className="mt-4 space-y-2.5">
              {NAV_LINKS.filter((l) => l.href !== "#top").map((l) => (
                <li key={l.href}>
                  <a href={l.href} className={linkClass}>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Footer: more">
            <h2 className={headingClass}>Explore</h2>
            <ul className="mt-4 space-y-2.5">
              {MORE_LINKS.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className={linkClass}>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Footer: account">
            <h2 className={headingClass}>Account</h2>
            <ul className="mt-4 space-y-2.5">
              {signedIn ? (
                <li>
                  <Link href="/dashboard" className={linkClass}>
                    Open dashboard
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link href="/sign-in" className={linkClass}>
                      Sign in
                    </Link>
                  </li>
                  <li>
                    <Link href="/sign-up" className={linkClass}>
                      Create an account
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </nav>
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-[#F7F5EF]/15 pt-6 text-xs leading-relaxed text-[#F7F5EF]/65 md:flex-row md:items-start md:justify-between">
          <p className="max-w-2xl">
            Readiness scores are educational estimates based on your CV and assessment performance. They are not a guarantee of employment, an offer, or a
            prediction of any hiring decision.
          </p>
          <p className="tnum shrink-0">© {new Date().getFullYear()} CareerCraft AI</p>
        </div>
      </div>
    </footer>
  );
}
