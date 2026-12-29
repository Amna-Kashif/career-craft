import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProductPreview } from "./product-preview";

const container = "mx-auto max-w-6xl px-5 sm:px-8";

/* ───────────────────────────── Hero ───────────────────────────── */

export function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section aria-labelledby="hero-title" className="rule-grid border-b border-border">
      <div className={cn(container, "grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.02fr_1fr] lg:gap-14 lg:py-24")}>
        <div className="animate-fade-up">
          <p className="eyebrow flex items-center gap-3">
            <span aria-hidden className="h-px w-8 bg-gold" />
            Career readiness, measured
          </p>
          <h1 id="hero-title" className="display mt-6 text-[40px] text-balance sm:text-[56px] lg:text-[62px]">
            Know Your Job Readiness Before You Apply.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Upload your CV, complete AI-powered skill assessments, and discover exactly what you need to become a stronger candidate.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href={signedIn ? "/dashboard" : "/sign-up"}>
                Analyze My CV <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#career-paths">Explore Career Paths</a>
            </Button>
          </div>
          <p className="mt-10 border-t border-border pt-5 font-serif text-lg text-foreground italic">Build skills. Prove readiness. Get hired.</p>
        </div>
        <div className="min-w-0">
          <ProductPreview />
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── Shared section chrome ───────────────────────────── */

function Section({
  id,
  number,
  eyebrow,
  title,
  lead,
  children,
  tinted,
}: {
  id: string;
  number: string;
  eyebrow: string;
  title: string;
  lead?: React.ReactNode;
  children: React.ReactNode;
  tinted?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-16 border-b border-border", tinted && "bg-muted/50")}>
      <div className={cn(container, "py-16 sm:py-20 lg:py-24")}>
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <p className="eyebrow flex items-center gap-3">
              <span className="tnum text-gold">{number}</span>
              <span aria-hidden className="h-px w-6 bg-border" />
              {eyebrow}
            </p>
            <h2 id={`${id}-title`} className="display mt-4 text-[30px] text-balance sm:text-[40px]">
              {title}
            </h2>
          </div>
          {lead && <div className="max-w-2xl self-end text-[15px] leading-relaxed text-muted-foreground sm:text-base lg:pb-1">{lead}</div>}
        </div>
        <div className="mt-10 sm:mt-12">{children}</div>
      </div>
    </section>
  );
}

function CheckList({ items, columns }: { items: readonly { title: string; body: string }[]; columns?: boolean }) {
  return (
    <ul className={cn("grid border-t border-border", columns && "md:grid-cols-2 md:gap-x-12")}>
      {items.map((it) => (
        <li key={it.title} className="flex gap-4 border-b border-border py-5">
          <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div>
            <h3 className="text-[15px] font-bold tracking-tight">{it.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{it.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ───────────────────────────── 01 How it works ───────────────────────────── */

const JOURNEY = [
  { title: "Upload your CV", body: "Add a PDF or DOCX. The text is extracted and read by AI to identify your education, experience, and skills." },
  { title: "Confirm your profile", body: "Review everything that was extracted and correct it. Nothing is used for personalisation until you confirm it." },
  { title: "Choose a target role", body: "Pick a role from the library or paste a job description. Your CV is compared with what that role requires." },
  { title: "Complete staged assessments", body: "Work through six stages, from fundamentals to a final readiness assessment, each unlocked by passing the last." },
  { title: "Read your readiness report", body: "See a scored, explained breakdown of where you are strong and where the evidence is thin." },
  { title: "Follow your roadmap", body: "Get a structured learning plan built around your weakest areas, then reassess to track your progress." },
] as const;

export function HowItWorks() {
  return (
    <Section
      id="how-it-works"
      number="01"
      eyebrow="How it works"
      title="How CareerCraft AI works"
      lead="A CV alone does not show readiness, and neither does a single quiz. CareerCraft AI combines what your CV says with what you can demonstrate across several assessment stages."
    >
      <ol className="grid border-t border-l border-border sm:grid-cols-2 lg:grid-cols-3">
        {JOURNEY.map((s, i) => (
          <li key={s.title} className="border-r border-b border-border bg-card p-6 sm:p-7">
            <p className="tnum font-serif text-3xl font-medium text-gold">{String(i + 1).padStart(2, "0")}</p>
            <h3 className="mt-5 text-base font-bold tracking-tight">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ───────────────────────────── 02 CV analysis ───────────────────────────── */

const CV_POINTS = [
  { title: "Structured extraction", body: "Education, work history, projects, certifications, and skills are pulled out of your document into an editable profile." },
  { title: "You stay in control", body: "Review and correct the extracted profile before it is used. You can edit it again at any time." },
  { title: "Privacy by default", body: "Your CV is stored privately. Contact details are stripped before the text is sent for AI processing." },
  { title: "Strengths and weak spots", body: "See which parts of your CV support your target role and which claims lack supporting detail." },
] as const;

export function CvAnalysis() {
  return (
    <Section
      id="cv-analysis"
      number="02"
      eyebrow="CV intelligence"
      title="AI-powered CV analysis"
      lead="Your CV is the starting point, not the verdict. The analysis turns it into a structured profile that every later step builds on."
      tinted
    >
      <CheckList items={CV_POINTS} columns />
    </Section>
  );
}

/* ───────────────────────────── 03 Assessments ───────────────────────────── */

const STAGES = [
  { n: "01", name: "CV and profile review", body: "How well your confirmed profile matches the target role." },
  { n: "02", name: "Foundation assessment", body: "Core concepts every candidate for the role should know." },
  { n: "03", name: "Role-specific skills", body: "The tools, methods, and knowledge specific to the job." },
  { n: "04", name: "Applied problem-solving", body: "Scenario-based questions that test judgement, not recall." },
  { n: "05", name: "Interview readiness", body: "How clearly you explain your experience and reasoning." },
  { n: "06", name: "Final readiness assessment", body: "A combined assessment across everything before it." },
] as const;

export function Assessments() {
  return (
    <Section
      id="assessments"
      number="03"
      eyebrow="Assessments"
      title="Personalized assessments"
      lead="Questions are generated by AI for your target role and your level of experience. Every new attempt receives fresh questions, so a retake measures what you have learned rather than what you remember."
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
        <ol className="border-t border-border">
          {STAGES.map((s) => (
            <li key={s.n} className="grid grid-cols-[3rem_1fr] items-baseline gap-x-4 border-b border-border py-4 sm:grid-cols-[3.5rem_15rem_1fr]">
              <span className="tnum font-serif text-xl font-medium text-gold">{s.n}</span>
              <h3 className="text-[15px] font-bold tracking-tight">{s.name}</h3>
              <p className="col-start-2 mt-1 text-sm leading-relaxed text-muted-foreground sm:col-start-3 sm:mt-0">{s.body}</p>
            </li>
          ))}
        </ol>
        <aside aria-label="Assessment rules" className="self-start rounded-lg border border-border bg-card p-6 shadow-soft sm:p-7">
          <p className="eyebrow">Default pass mark</p>
          <p className="tnum mt-2 font-serif text-6xl font-medium tracking-tight">70%</p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Each stage unlocks only after the previous one is passed. Progression is checked on the server, not in your browser.
          </p>
          <ul className="mt-5 space-y-3 border-t border-border pt-5 text-sm">
            {["Six stages, taken in order", "Fresh questions on every attempt", "Retakes available when you are ready", "Written feedback on your answers"].map((t) => (
              <li key={t} className="flex gap-3">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </Section>
  );
}

/* ───────────────────────────── 04 Job-specific evaluation ───────────────────────────── */

const EVALUATION_POINTS = [
  { title: "Measured against the role", body: "Requirements come from the role you choose or the job description you paste, not from a generic checklist." },
  { title: "Matched and missing skills", body: "See which requirements your CV already covers, which are partly covered, and which do not appear at all." },
  { title: "Claims checked by assessment", body: "A skill listed on your CV is treated as a claim until your assessment answers support it." },
  { title: "Calibrated to your level", body: "Question difficulty reflects whether you are a student, a fresh graduate, or an experienced professional." },
] as const;

export function SkillEvaluation() {
  return (
    <Section
      id="skill-evaluation"
      number="04"
      eyebrow="Role fit"
      title="Job-specific skill evaluation"
      lead="Readiness only means something in relation to a particular job. Every comparison, question, and score is tied to the role you are aiming for."
      tinted
    >
      <CheckList items={EVALUATION_POINTS} columns />
    </Section>
  );
}

/* ───────────────────────────── 05 Readiness reports ───────────────────────────── */

const CLASSIFICATIONS = [
  { range: "90–100", label: "Highly Ready", body: "Consistent evidence across your CV and every assessment stage.", bar: "bg-gold", width: "100%" },
  { range: "80–89", label: "Job Ready", body: "Solid evidence for the role, with a small number of areas to polish.", bar: "bg-success", width: "89%" },
  { range: "70–79", label: "Developing Readiness", body: "A sound base with identifiable gaps to close before applying widely.", bar: "bg-primary", width: "79%" },
  { range: "50–69", label: "Needs Improvement", body: "Important requirements for the role are not yet demonstrated.", bar: "bg-warning", width: "69%" },
  { range: "Below 50", label: "Foundational Development Required", body: "Start with the fundamentals; the roadmap sets out where to begin.", bar: "bg-destructive", width: "49%" },
] as const;

export function ReadinessReports() {
  return (
    <Section
      id="readiness-reports"
      number="05"
      eyebrow="Reports"
      title="Career readiness reports"
      lead="Your report combines CV relevance, foundation knowledge, role-specific skills, applied problem-solving, and interview readiness into one score, and explains how each part contributed. Reports can be exported."
    >
      <dl className="border-t border-border">
        {CLASSIFICATIONS.map((c) => (
          <div key={c.label} className="grid items-center gap-x-6 gap-y-2 border-b border-border py-5 sm:grid-cols-[7rem_17rem_1fr] lg:grid-cols-[8rem_20rem_1fr_10rem]">
            <dt className="tnum font-serif text-2xl font-medium tracking-tight">{c.range}</dt>
            <dd className="text-[15px] font-bold tracking-tight">{c.label}</dd>
            <dd className="text-sm leading-relaxed text-muted-foreground">{c.body}</dd>
            <dd aria-hidden className="hidden h-1.5 overflow-hidden rounded-full bg-muted lg:block">
              <span className={cn("block h-full rounded-full", c.bar)} style={{ width: c.width }} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 max-w-3xl border-l-2 border-gold pl-4 text-sm leading-relaxed text-foreground">
        Readiness scores are educational estimates based on your CV and your assessment performance. They are not a guarantee of employment and do not
        predict any employer&apos;s hiring decision.
      </p>
    </Section>
  );
}

/* ───────────────────────────── 06 Skill gaps ───────────────────────────── */

const GAP_POINTS = [
  { title: "Based on evidence", body: "A gap is reported only where your CV or your assessment answers actually show one, with the reason stated." },
  { title: "Ranked by importance", body: "Gaps are ordered by how much they matter for the target role, so you know what to work on first." },
  { title: "Claimed versus demonstrated", body: "Skills you list but did not demonstrate are separated from skills that are missing altogether." },
  { title: "Updated as you improve", body: "Reassessing a skill updates the gap analysis, so closed gaps stop appearing." },
] as const;

export function SkillGaps() {
  return (
    <Section
      id="skill-gaps"
      number="06"
      eyebrow="Gap analysis"
      title="Skill gap identification"
      lead="Knowing your score is less useful than knowing why. The gap analysis names the specific skills standing between you and the role."
      tinted
    >
      <CheckList items={GAP_POINTS} columns />
    </Section>
  );
}

/* ───────────────────────────── 07 Roadmaps ───────────────────────────── */

const ROADMAP_STEPS = [
  { phase: "First", title: "Close the critical gaps", body: "Focused topics and practice tasks for the skills the role depends on most." },
  { phase: "Next", title: "Strengthen what is developing", body: "Deeper work on skills you partly demonstrated, sized to the study time you have." },
  { phase: "Then", title: "Reassess and adjust", body: "Retake the relevant stage with new questions. The roadmap adapts to your latest results." },
] as const;

export function Roadmaps() {
  return (
    <Section
      id="roadmaps"
      number="07"
      eyebrow="Roadmaps"
      title="Personalized learning roadmaps"
      lead="Each roadmap is generated from your own gaps and your available study time, then revised as your assessment results change."
    >
      <ol className="grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-3">
        {ROADMAP_STEPS.map((s) => (
          <li key={s.title} className="bg-card p-6 sm:p-7">
            <p className="eyebrow">{s.phase}</p>
            <h3 className="mt-3 font-serif text-xl font-medium tracking-tight">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ───────────────────────────── 08 Career paths ───────────────────────────── */

const ROLE_LIBRARY = [
  {
    industry: "Finance and Accounting",
    roles: ["Financial Analyst", "Accounts Assistant", "Finance Officer", "Audit Associate", "Banking Officer", "Bookkeeper", "Tax Associate"],
  },
  {
    industry: "Technology",
    roles: ["Frontend Developer", "Backend Developer", "Full Stack Developer", "Software Engineer", "Data Analyst", "Business Intelligence Analyst", "UI/UX Designer", "QA Analyst"],
  },
  {
    industry: "Business and Management",
    roles: ["Business Analyst", "Project Coordinator", "HR Officer", "Marketing Executive", "Operations Executive", "Supply Chain Assistant"],
  },
] as const;

export function CareerPaths({ signedIn }: { signedIn: boolean }) {
  return (
    <Section
      id="career-paths"
      number="08"
      eyebrow="Career paths"
      title="Choose the role you are working towards"
      lead="Start from the role library, grouped by industry, or bring a specific vacancy."
      tinted
    >
      <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-3">
        {ROLE_LIBRARY.map((g, i) => (
          <div key={g.industry} className="bg-card p-6 sm:p-7">
            <p className="tnum eyebrow">
              {String(i + 1).padStart(2, "0")} · {g.roles.length} roles
            </p>
            <h3 className="mt-3 font-serif text-2xl font-medium tracking-tight">{g.industry}</h3>
            <ul className="mt-5 border-t border-border">
              {g.roles.map((r) => (
                <li key={r} className="border-b border-border py-2.5 text-sm font-medium last:border-0">
                  {r}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-4 rounded-lg border border-dashed border-input bg-card/60 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-[15px] font-bold tracking-tight">…or paste any job description</h3>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
            If your target role is not listed, paste the vacancy text. Its requirements are analysed and used as the basis for your assessments.
          </p>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link href={signedIn ? "/dashboard" : "/sign-up"}>
            {signedIn ? "Open dashboard" : "Get Started"} <ArrowUpRight aria-hidden />
          </Link>
        </Button>
      </div>
    </Section>
  );
}

/* ───────────────────────────── 09 Features ───────────────────────────── */

const FEATURES = [
  { title: "Interview Studio", body: "Practise role-specific interview questions and receive written feedback on the structure, relevance, and clarity of your answers." },
  { title: "AI career coach", body: "Ask questions about your results, your gaps, and your next steps, answered with your confirmed profile and scores as context." },
  { title: "CV improvement studio", body: "Get specific suggestions for strengthening your CV for the target role, based on what the analysis found." },
  { title: "Progress analytics", body: "Follow your scores across attempts and stages, and see which skills are improving over time." },
  { title: "Achievements", body: "Milestones are recorded as you pass stages and close gaps, so progress is visible and earned." },
] as const;

export function Features() {
  return (
    <Section
      id="features"
      number="09"
      eyebrow="Features"
      title="Tools for the work between assessments"
      lead="Assessment shows where you stand. These tools help you move."
    >
      <ul className="grid border-t border-l border-border sm:grid-cols-2 lg:grid-cols-6">
        {FEATURES.map((f, i) => (
          <li key={f.title} className={cn("border-r border-b border-border bg-card p-6 sm:p-7", i < 3 ? "lg:col-span-2" : "lg:col-span-3", i === 4 && "sm:col-span-2")}>
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-medium tracking-tight">{f.title}</h3>
              {f.title === "Achievements" && <span aria-hidden className="size-2 rounded-full bg-gold" />}
            </div>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{f.body}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ───────────────────────────── 10 FAQ ───────────────────────────── */

const FAQS = [
  {
    q: "How are the assessment questions generated?",
    a: "Questions are written by an AI model for your target role, your experience level, and the stage you are on. Each generated question is validated before it is shown, and checked against questions you have already seen so that attempts do not repeat.",
  },
  {
    q: "Is my CV private?",
    a: "Yes. Your CV is stored privately and is only accessible to your account. Contact details are stripped from the text before it is sent for AI processing. You can delete your CV and your data at any time.",
  },
  {
    q: "Does a high score guarantee a job?",
    a: "No. A readiness score is an educational estimate of how your demonstrated skills compare with a role's requirements. Hiring decisions depend on many things this platform cannot see or influence, and no score guarantees an interview or an offer.",
  },
  {
    q: "Which file types can I upload?",
    a: "PDF and DOCX.",
  },
  {
    q: "Can I retake an assessment?",
    a: "Yes. You can retake a stage, and every attempt receives fresh questions, so your new score reflects what you know now.",
  },
] as const;

export function Faq() {
  return (
    <Section id="faq" number="10" eyebrow="Questions" title="Frequently asked questions" tinted>
      <div className="mx-auto max-w-3xl border-t border-border">
        {FAQS.map((f) => (
          <details key={f.q} className="group border-b border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-base font-bold tracking-tight [&::-webkit-details-marker]:hidden">
              {f.q}
              <Plus className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-45" aria-hidden />
            </summary>
            <p className="max-w-2xl pb-6 text-[15px] leading-relaxed text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

/* ───────────────────────────── Final CTA ───────────────────────────── */

export function FinalCta({ signedIn }: { signedIn: boolean }) {
  const light = "bg-[#F7F5EF] text-[#183D35] hover:bg-[#F7F5EF]/90";
  const outline = "border-[#F7F5EF]/40 text-[#F7F5EF] hover:bg-[#F7F5EF]/10 hover:text-[#F7F5EF]";
  return (
    <section aria-labelledby="cta-title" className="border-b border-[#F7F5EF]/15 bg-[#183D35] text-[#F7F5EF]">
      <div className={cn(container, "grid items-end gap-8 py-16 sm:py-20 lg:grid-cols-[1fr_auto]")}>
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] text-[#A8B9A5] uppercase">Build skills. Prove readiness. Get hired.</p>
          <h2 id="cta-title" className="display mt-4 max-w-2xl text-[32px] text-balance sm:text-5xl">
            Find out where you stand, and what to work on next.
          </h2>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#F7F5EF]/75">Start with your CV. You can delete it, and everything derived from it, whenever you choose.</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg" className={light}>
            <Link href={signedIn ? "/dashboard" : "/sign-up"}>
              {signedIn ? "Open dashboard" : "Analyze My CV"} <ArrowRight aria-hidden />
            </Link>
          </Button>
          {!signedIn && (
            <Button asChild size="lg" variant="outline" className={outline}>
              <Link href="/sign-in">Sign In</Link>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
