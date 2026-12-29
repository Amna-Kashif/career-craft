import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Copy } from "lucide-react";
import { BankToggleButton } from "@/components/admin/bank-toggle-button";
import { SectionTitle, TableWrap, Td, Th, Tr, int } from "@/components/admin/table";
import { Alert, Badge, Card, CardContent, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/session";
import { findDuplicateGroups, getQualityReport, type QualityFlag } from "@/lib/services/question-bank-admin";

export const metadata: Metadata = { title: "Quality and duplicates" };

const FLAGS: Record<QualityFlag, { label: string; help: string }> = {
  "short-explanation": { label: "Short explanation", help: "The explanation is under 60 characters. Learners rely on it to understand a mistake." },
  "answer-length-cue": { label: "Answer-length cue", help: "The correct option is much longer than every distractor, which lets test-takers guess it without knowing the subject." },
  "low-accuracy": { label: "Low accuracy", help: "Served at least 15 times with under 30% correct. The key may be wrong or the question ambiguous." },
  "too-easy": { label: "Too easy", help: "Served at least 30 times with over 97% correct. It may not discriminate between candidates." },
  "user-reported": { label: "User reported", help: "A learner flagged this question and the report is unresolved." },
  "no-roles": { label: "No roles", help: "Not tagged to any job role, so it is only served through category matches." },
};

const CHECKLIST = [
  "Original wording, not copied from textbooks, exam boards or websites.",
  "Exactly one defensible answer; a knowledgeable professional could not argue for a second option.",
  "Every number and fact verified, including software behaviour and function names.",
  "Neutral jurisdiction: general principles, not one country's rates, statutes or holidays.",
  "Plausible distractors that reflect real misconceptions; no joke options, and no all/none of the above.",
  "No cues: the correct option is not systematically longest, most detailed or the only absolute; vary its position.",
  "Self-contained: no images, links or references to other questions.",
  "Job-relevant, respectful and inclusive wording.",
];

export default async function BankQualityPage() {
  await requireAdmin();
  const [dupes, quality] = await Promise.all([findDuplicateGroups(), getQualityReport()]);
  const flagKeys = Object.keys(FLAGS) as QualityFlag[];

  return (
    <>
      <Link href="/admin/question-bank" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden /> Question bank
      </Link>
      <PageHeader eyebrow="Question bank" title="Duplicates and quality review" description="Both checks look only at active questions and use live data. Fix or deactivate what they find; nothing here changes questions automatically." />

      <section>
        <SectionTitle title="Possible duplicates" description={`Compared ${int(dupes.scanned)} active questions at a similarity threshold of ${Math.round(dupes.threshold * 100)}%.${dupes.total > dupes.pairs.length ? ` Showing the closest ${dupes.pairs.length} of ${int(dupes.total)} pairs.` : ""}`} />
        {dupes.pairs.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No near-duplicates found" description="No two active questions are similar enough to flag." />
        ) : (
          <div className="space-y-4">
            {dupes.pairs.map((p) => (
              <Card key={`${p.a.id}-${p.b.id}`}>
                <CardContent className="space-y-3 pt-5 sm:pt-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Copy className="size-4 text-muted-foreground" aria-hidden />
                    <span className="tnum text-sm font-semibold">Similarity {Math.round(p.score * 100)}%</span>
                    {p.exact && <Badge tone="danger">Exact duplicate</Badge>}
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {[p.a, p.b].map((s) => (
                      <div key={s.id} className="flex flex-col rounded-md border border-border p-3">
                        <p className="text-xs text-muted-foreground">
                          {s.category}
                          {s.key ? ` · ${s.key}` : ""}
                        </p>
                        <p className="mt-1 flex-1 text-sm">{s.text}</p>
                        <div className="mt-3 flex gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/admin/question-bank/${s.id}`}>Edit</Link>
                          </Button>
                          <BankToggleButton id={s.id} active />
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="mt-12">
        <SectionTitle title="Quality review" description={`${int(quality.flagged)} of ${int(quality.checked)} active questions have at least one flag.${quality.items.length < quality.flagged ? ` The ${quality.items.length} most flagged are listed.` : ""}`} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {flagKeys.map((f) => (
            <Card key={f}>
              <CardContent className="pt-5 sm:pt-6">
                <Stat label={FLAGS[f].label} value={int(quality.counts[f] ?? 0)} hint={FLAGS[f].help} />
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-6">
          {quality.items.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Nothing flagged" description="No active question currently trips a quality check." />
          ) : (
            <TableWrap label="Flagged questions">
              <thead>
                <tr>
                  <Th>Question</Th>
                  <Th>Flags</Th>
                  <Th className="text-right">Served</Th>
                  <Th className="text-right">Accuracy</Th>
                  <Th className="text-right">Reports</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {quality.items.map((i) => (
                  <Tr key={i.id}>
                    <Td className="max-w-md min-w-64">
                      <p className="line-clamp-2 text-sm" title={i.text}>
                        {i.text}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {i.category}
                        {i.key ? ` · ${i.key}` : ""}
                      </p>
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {i.flags.map((f) => (
                          <Badge key={f} tone={f === "user-reported" || f === "low-accuracy" ? "danger" : "warning"} title={FLAGS[f].help}>
                            {FLAGS[f].label}
                          </Badge>
                        ))}
                      </div>
                    </Td>
                    <Td className="tnum text-right">{int(i.served)}</Td>
                    <Td className="tnum text-right">{i.accuracy === null ? "—" : `${i.accuracy}%`}</Td>
                    <Td className="tnum text-right">{int(i.userReports)}</Td>
                    <Td>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/admin/question-bank/${i.id}`}>Edit</Link>
                      </Button>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </div>
      </section>

      <section className="mt-12">
        <Alert tone="info" title="Review checklist">
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {CHECKLIST.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Alert>
      </section>
    </>
  );
}
