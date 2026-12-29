import { Badge, Progress } from "@/components/ui/card";
import { TopicPracticeButton } from "@/components/practice/topic-practice-button";
import { CATEGORY_LABEL, CATEGORY_TONE, num, type MatrixCategoryKey } from "./shared";

export type PracticeCompetency = {
  name: string;
  kind: string;
  essential: boolean;
  requiredProficiency: number;
  assessed: number | null;
  category: MatrixCategoryKey;
  practiceTopic: { categorySlug: string; categoryName: string; subcategorySlug: string | null; subcategoryName: string | null } | null;
};

/** Your role's skills: measured level and a practice entry point where the question bank covers the skill. */
export function PracticeList({ competencies, highlight }: { competencies: PracticeCompetency[]; highlight: string | null }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {competencies.map((c) => {
        const isHighlight = c.name === highlight;
        return (
          <li key={c.name} className={`flex flex-col gap-3 rounded-lg border bg-card p-5 shadow-soft ${isHighlight ? "border-gold ring-2 ring-gold/30" : "border-border"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold tracking-tight">{c.name}</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone={CATEGORY_TONE[c.category]}>{CATEGORY_LABEL[c.category]}</Badge>
                  {c.essential && <Badge tone="gold">Essential</Badge>}
                  <Badge tone="outline">{c.kind === "tool" ? "Tool" : "Skill"}</Badge>
                </div>
              </div>
              {c.practiceTopic && <TopicPracticeButton categorySlug={c.practiceTopic.categorySlug} subcategorySlug={c.practiceTopic.subcategorySlug} label={c.name} variant={isHighlight ? "primary" : "outline"} />}
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  Measured level: <span className="tnum font-semibold text-foreground">{c.assessed === null ? "Not assessed" : `${num(c.assessed)}%`}</span>
                </span>
                <span className="tnum">Required {c.requiredProficiency}%</span>
              </div>
              <Progress value={c.assessed ?? 0} tone={c.category === "strength" ? "success" : c.category === "developing" ? "warning" : c.category === "priority" ? "danger" : "primary"} label={`${c.name} measured level`} />
            </div>
            <p className="text-xs text-muted-foreground">
              {c.practiceTopic ? `Practice draws on ${c.practiceTopic.categoryName}${c.practiceTopic.subcategoryName ? `: ${c.practiceTopic.subcategoryName}` : ""}.` : "The question bank does not cover this skill yet."}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
