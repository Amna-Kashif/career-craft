import Link from "next/link";
import { CheckCircle2, Dumbbell } from "lucide-react";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Progress } from "@/components/ui/card";
import { num } from "./shared";

type Counts = { total: number; correct: number; incorrect: number; unanswered: number };
export type TopicResult = { categoryName: string; subcategoryName: string; categorySlug: string; subcategorySlug: string; correct: number; total: number; percent: number; weak: boolean };

export function ScoreBreakdown({
  counts,
  awarded,
  totalMarks,
  score,
  practice,
  passed,
  passMark,
  duration,
  difficulty,
}: {
  counts: Counts;
  awarded: number;
  totalMarks: number;
  score: number;
  practice: boolean;
  passed: boolean;
  passMark: number;
  duration: string;
  difficulty: string;
}) {
  const items = [
    { k: "Total questions", v: String(counts.total) },
    { k: "Correct", v: String(counts.correct) },
    { k: "Incorrect", v: String(counts.incorrect) },
    { k: "Unanswered", v: String(counts.unanswered) },
    { k: "Marks obtained", v: `${num(awarded)} / ${num(totalMarks)}` },
    { k: "Percentage", v: `${num(score)}%` },
    { k: practice ? "Result" : "Pass / fail", v: practice ? "Practice" : passed ? `Pass (${passMark}%)` : `Not passed (${passMark}%)` },
    { k: "Time taken", v: duration },
    { k: "Difficulty", v: difficulty },
  ];
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Score breakdown</CardTitle>
        <CardDescription>{practice ? "Practice attempts do not count toward stage progress or your readiness score." : "How this attempt was scored."}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3">
          {items.map((m) => (
            <div key={m.k} className="bg-card p-4">
              <dt className="eyebrow">{m.k}</dt>
              <dd className="tnum mt-1 font-serif text-xl font-medium tracking-tight">{m.v}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export function TopicPerformance({ topics }: { topics: TopicResult[] }) {
  if (topics.length === 0) return null;
  const weak = topics.filter((t) => t.weak);
  const link = (t: TopicResult) => `/dashboard/practice?category=${encodeURIComponent(t.categorySlug)}&subcategory=${encodeURIComponent(t.subcategorySlug)}`;
  return (
    <>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Performance by topic</CardTitle>
          <CardDescription>Correct answers per topic in this attempt, weakest first. Topics below 70% are marked as weak.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-4">
            {topics.map((t) => (
              <li key={`${t.categorySlug}/${t.subcategorySlug}`}>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                  <span className="min-w-0 font-semibold">
                    {t.subcategoryName} <span className="font-normal text-muted-foreground">· {t.categoryName}</span>
                    {t.weak && (
                      <Badge tone="danger" className="ml-2 align-middle">
                        Weak topic
                      </Badge>
                    )}
                  </span>
                  <span className="tnum shrink-0 text-muted-foreground">
                    <span className="font-semibold text-foreground">{num(t.percent)}%</span> · {t.correct} of {t.total} correct
                  </span>
                </div>
                <Progress value={t.percent} tone={t.weak ? "danger" : "success"} label={`${t.subcategoryName} score`} />
                {t.weak && (
                  <Link href={link(t)} className="mt-1.5 inline-block text-xs font-semibold text-primary underline underline-offset-4 hover:no-underline">
                    Practise {t.subcategoryName}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {weak.length > 0 ? (
        <Alert tone="warning" title="Weak topics to revise" className="mb-6">
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {weak.map((t) => (
              <li key={`${t.categorySlug}/${t.subcategorySlug}`}>
                <span className="font-semibold text-foreground">{t.subcategoryName}</span> ({t.categoryName}) — {num(t.percent)}%, {t.correct} of {t.total}.{" "}
                <Link href={link(t)}>
                  <Dumbbell className="mr-1 inline size-3" aria-hidden />
                  Practise this topic
                </Link>
              </li>
            ))}
          </ul>
        </Alert>
      ) : (
        <Alert tone="success" title="No weak topics in this attempt" className="mb-6">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5" aria-hidden /> Every topic was at 70% or above. Keep the skills fresh with an occasional practice set.
          </span>
        </Alert>
      )}
    </>
  );
}
