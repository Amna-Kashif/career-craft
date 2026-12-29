import { cn } from "@/lib/utils";

/**
 * CareerCraft AI mark: three ascending bars (skill progression) cut by a single rising
 * diagonal (career growth) that ends in a gold node (the insight/readiness point).
 */
export function LogoMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  const fg = inverted ? "#F7F5EF" : "var(--primary)";
  const bg = inverted ? "#183D35" : "var(--background)";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden role="img">
      <rect x="1" y="1" width="30" height="30" rx="7" fill={inverted ? "#245046" : "var(--primary)"} />
      <rect x="7" y="18" width="4" height="7" rx="1" fill={inverted ? fg : "var(--primary-foreground)"} opacity="0.55" />
      <rect x="14" y="13.5" width="4" height="11.5" rx="1" fill={inverted ? fg : "var(--primary-foreground)"} opacity="0.78" />
      <rect x="21" y="9" width="4" height="16" rx="1" fill={inverted ? fg : "var(--primary-foreground)"} />
      <path d="M6 15.5 L13 11 L18.5 12.5 L24 6.5" fill="none" stroke={inverted ? bg : "var(--primary)"} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 15.5 L13 11 L18.5 12.5 L24 6.5" fill="none" stroke="#B59152" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="6.5" r="2.4" fill="#B59152" stroke={inverted ? "#245046" : "var(--primary)"} strokeWidth="1" />
    </svg>
  );
}

export function Logo({ className, inverted, compact }: { className?: string; inverted?: boolean; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark inverted={inverted} />
      {!compact && (
        <span className={cn("text-[17px] leading-none font-extrabold tracking-tight", inverted ? "text-[#F7F5EF]" : "text-foreground")}>
          CareerCraft <span className="font-serif font-medium text-gold italic">AI</span>
        </span>
      )}
    </span>
  );
}
