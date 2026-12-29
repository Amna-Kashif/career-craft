import { errorMessage } from "@/lib/actions/run";
import { assertUser } from "@/lib/auth/session";
import { Doc } from "@/lib/pdf";
import { getAnalytics } from "@/lib/services/dashboard";
import { computeReadinessFor, getLatestNarrativeReport, getSkillMatrix } from "@/lib/services/readiness";
import { getActiveTarget, getOwnedTarget } from "@/lib/services/targets";
import { formatDate } from "@/lib/utils";

const CATEGORY = { strength: "Demonstrated strength", developing: "Developing skill", priority: "Priority improvement", not_assessed: "Not yet assessed" } as const;
const STAGE: Record<string, string> = { foundation: "Foundation", role_skills: "Role-specific skills", applied: "Applied problem-solving", interview: "Interview readiness", final: "Final assessment", practice: "Practice" };

/** PDF export. ?type=readiness (default) or ?type=analytics; optional ?targetId=. */
export async function GET(request: Request) {
  try {
    const user = await assertUser();
    const url = new URL(request.url);
    const type = url.searchParams.get("type") === "analytics" ? "analytics" : "readiness";
    const targetId = url.searchParams.get("targetId");
    const target = targetId ? await getOwnedTarget(user.id, targetId) : await getActiveTarget(user.id);
    if (!target) return Response.json({ ok: false, error: "Choose a target role first." }, { status: 400 });

    const d = await Doc.create(`CareerCraft AI · ${user.name} · Generated ${formatDate(new Date())} · Readiness scores are educational estimates, not guarantees of employment or employer eligibility decisions.`);
    const readiness = await computeReadinessFor(user.id, target.id);
    const matrix = await getSkillMatrix(user.id, target.id);

    if (type === "readiness") {
      d.title(`Job readiness report`, target.title);
      d.text(`Prepared for ${user.name} on ${formatDate(new Date())}.`, { muted: true });
      if (readiness) {
        const r = readiness.result;
        d.heading("Overall readiness");
        if (r.overallScore !== null) d.text(`${r.overallScore}% - ${r.classification}`, { size: 16, bold: true });
        else d.text(r.provisionalScore !== null ? `Final score pending. Provisional score across completed components: ${r.provisionalScore}%.` : "Final score pending. No components are complete yet.", { bold: true });
        d.heading("Score components");
        for (const c of r.components) d.row(`${c.label} (weight ${c.weight}%)`, c.score === null ? "Pending" : `${c.score}%`, c.score);
        d.text("The overall score is the weighted average of the components above, using each stage's best completed attempt. Pending components are never counted as zero; the final score appears once every stage is complete.", { muted: true, size: 9 });
        d.heading("Stages");
        for (const s of readiness.stages) d.row(`${s.position}. ${s.title}`, s.passed ? `Passed${s.bestScore !== null ? ` · ${s.bestScore}%` : ""}` : s.attemptsCount > 0 ? `Not passed · best ${s.bestScore}%` : s.status === "locked" ? "Locked" : "Not attempted");
      }
      const narrative = await getLatestNarrativeReport(user.id, target.id);
      if (narrative?.narrative) {
        d.heading(`Summary (written ${formatDate(narrative.createdAt)})`).text(narrative.narrative.headline, { bold: true }).text(narrative.narrative.summary);
        if (narrative.narrative.strengths.length) d.heading("Strengths").bullets(narrative.narrative.strengths);
        if (narrative.narrative.risks.length) d.heading("Risks").bullets(narrative.narrative.risks);
        if (narrative.narrative.nextSteps.length) d.heading("Recommended next steps").bullets(narrative.narrative.nextSteps);
      }
      if (matrix?.rows.length) {
        d.heading("Competencies (required vs assessed)");
        for (const row of matrix.rows) d.row(`${row.name}${row.essential ? " *" : ""}`, row.assessed === null ? "Not yet assessed" : `${row.assessed}% of ${row.requiredProficiency}% · ${CATEGORY[row.category]}`);
        d.text("* essential skill for this role.", { muted: true, size: 9 });
      }
    } else {
      const a = await getAnalytics(user.id, { targetId: target.id });
      d.title("Progress analytics", target.title);
      d.heading("Totals");
      d.row("Assessments completed", String(a.totals.attempts));
      d.row("Stage attempt success rate", a.totals.successRate === null ? "-" : `${a.totals.successRate}%`);
      d.row("Average score", a.totals.avgScore === null ? "-" : `${a.totals.avgScore}%`);
      d.row("Time in assessments", `${Math.round(a.totals.practiceSeconds / 60)} min`);
      d.row("Learning tasks completed", `${a.roadmap.done} of ${a.roadmap.total}`);
      d.row("Interview sessions", String(a.totals.interviewSessions));
      d.heading("Assessment history");
      if (a.results.length === 0) d.text("No completed assessments yet.", { muted: true });
      for (const r of a.results) d.row(`${formatDate(r.createdAt)} · ${STAGE[r.stageKey] ?? r.stageKey}${r.practiceCompetency ? `: ${r.practiceCompetency}` : ""} (attempt ${r.attemptNo})`, `${r.score}%`, r.score);
      d.heading("Performance by competency");
      if (a.competencies.length === 0) d.text("No competency evidence yet.", { muted: true });
      for (const c of a.competencies) d.row(c.name, `${c.percent}%${c.attempts > 1 ? ` (${c.change >= 0 ? "+" : ""}${c.change})` : ""}`, c.percent);
    }
    const bytes = await d.bytes();
    return new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="careercraft-${type}-report.pdf"`, "cache-control": "no-store" },
    });
  } catch (e) {
    const m = errorMessage(e);
    return Response.json({ ok: false, error: m.message }, { status: m.status });
  }
}
