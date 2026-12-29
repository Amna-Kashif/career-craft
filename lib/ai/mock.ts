/**
 * TEST-ONLY provider. Selected with AI_PROVIDER=mock and refused when NODE_ENV=production (see lib/env.ts).
 * It lets automated tests exercise the full pipeline (schemas, validation, duplicate detection,
 * grading, progression) without network access. Its output is deliberately artificial and obviously
 * labelled; it is never a substitute for real AI output.
 */
import type { AiTask } from "./provider";
import type { CvProfile, GeneratedQuestion } from "./schemas";

if (process.env.NODE_ENV === "production") {
  throw new Error("The mock AI provider cannot be loaded in production.");
}

const WORDS =
  "amber falcon ledger harbor quartz meadow lantern copper violet summit orchard pebble compass thistle walnut ember glacier saffron timber marble ripple cobalt heron juniper prairie cedar onyx willow breeze canyon delta fjord garnet hazel indigo jasper kestrel lagoon maple nectar opal pine quill raven sable tundra umber vale wren yarrow zephyr anchor beacon cipher dune echo flint grove haven isle jade knoll loom mist north oasis plume quay reef spire tide".split(
    " ",
  );
const pick = () => WORDS[Math.floor(Math.random() * WORDS.length)];
const phrase = (n: number) => Array.from({ length: n }, pick).join(" ");
const rnd = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));

const KNOWN_SKILLS = ["Excel", "SQL", "Python", "JavaScript", "React", "TypeScript", "Financial analysis", "Bookkeeping", "Budgeting", "Accounting", "Communication", "Teamwork", "Git", "HTML", "CSS", "Power BI", "Forecasting", "Reconciliation"];

type Slot = { slot: number; competency: string; type: GeneratedQuestion["type"]; difficulty: number; marks: number };

function mockQuestion(s: Slot): GeneratedQuestion {
  const base: GeneratedQuestion = {
    slot: s.slot,
    type: s.type,
    text: "",
    context: "",
    competency: s.competency,
    difficulty: s.difficulty,
    jobRequirement: s.competency,
    estimatedSeconds: 60,
    maxMarks: s.marks,
    options: [],
    correctOptionIndexes: [],
    correctBoolean: false,
    numericAnswer: 0,
    numericTolerance: 0,
    numericUnit: "",
    rubric: [],
    modelAnswer: "",
    explanation: "Mock explanation generated for automated tests.",
  };
  const tag = phrase(7);
  if (s.type === "mcq_single") {
    const correct = rnd(0, 3);
    const options = Array.from({ length: 4 }, (_, i) => (i === correct ? `Right ${pick()} ${pick()}` : `Wrong ${pick()} ${pick()} ${i}`));
    return { ...base, text: `[Test double] ${tag} — pick the option that starts with Right. (${s.competency})`, options, correctOptionIndexes: [correct] };
  }
  if (s.type === "mcq_multi") {
    const a = rnd(0, 1);
    const b = rnd(2, 3);
    const options = Array.from({ length: 4 }, (_, i) => (i === a || i === b ? `Right ${pick()} ${pick()} ${i}` : `Wrong ${pick()} ${pick()} ${i}`));
    return { ...base, text: `[Test double] ${tag} — select all that apply: every option that starts with Right. (${s.competency})`, options, correctOptionIndexes: [a, b] };
  }
  if (s.type === "true_false") {
    return { ...base, text: `[Test double] ${tag} — this placeholder statement about ${s.competency} is marked true.`, correctBoolean: true };
  }
  if (s.type === "numerical") {
    const x = rnd(100, 900);
    const y = rnd(10, 90);
    return { ...base, text: `[Test double] ${tag} — for ${s.competency}, add ${x} and ${y}. Give a whole number.`, numericAnswer: x + y, numericTolerance: 0, numericUnit: "" };
  }
  const half = s.marks / 2;
  return {
    ...base,
    text: `[Test double] ${tag} — in a few sentences, describe how you would apply ${s.competency} at work.`,
    context: s.type === "case_study" || s.type === "code_reading" ? `Mock supporting material: ${phrase(14)}. ${phrase(10)}.` : "",
    rubric: [
      { criterion: "Addresses the task directly", points: half },
      { criterion: "Gives specific supporting detail", points: s.marks - half },
    ],
    modelAnswer: "A mock model answer for automated tests.",
  };
}

function mockProfile(text: string): CvProfile {
  const lower = text.toLowerCase();
  const found = KNOWN_SKILLS.filter((k) => lower.includes(k.toLowerCase()));
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const degreeLine = lines.find((l) => /\b(bachelor|bsc|bs |bba|master|msc|mba|diploma)\b/i.test(l));
  const jobLine = lines.find((l) => /\b(intern|assistant|analyst|developer|officer|engineer|executive)\b/i.test(l));
  return {
    summary: lines.slice(0, 2).join(" ").slice(0, 300),
    education: degreeLine ? [{ institution: "", degree: degreeLine.slice(0, 120), field: "", startDate: "", endDate: "", details: "" }] : [],
    experience: jobLine ? [{ title: jobLine.slice(0, 120), organization: "", kind: /intern/i.test(jobLine) ? "internship" : "employment", startDate: "", endDate: "", bullets: lines.filter((l) => /^[-•*]/.test(l)).slice(0, 4).map((l) => l.replace(/^[-•*]\s*/, "")) }] : [],
    technicalSkills: found.filter((f) => !["Communication", "Teamwork", "Excel", "Git", "Power BI"].includes(f)),
    softSkills: found.filter((f) => ["Communication", "Teamwork"].includes(f)),
    tools: found.filter((f) => ["Excel", "Git", "Power BI"].includes(f)),
    certifications: [],
    projects: [],
    languages: /english/i.test(text) ? ["English"] : [],
    achievements: [],
  };
}

type Dict = Record<string, unknown>;

export async function mockStructured(task: AiTask, input: unknown): Promise<unknown> {
  const i = (input ?? {}) as Dict;
  switch (task) {
    case "cv.parse":
      return mockProfile(String(i.text ?? ""));
    case "cv.ocr":
      return { text: "" };
    case "cv.analyze": {
      const sc = (n: number, what: string) => ({ score: n, reason: `[Test double] ${what} score produced by the mock provider.` });
      return {
        quality: sc(68, "Quality"),
        ats: sc(72, "ATS estimate"),
        roleRelevance: sc(61, "Role relevance"),
        experienceRelevance: sc(58, "Experience relevance"),
        educationRelevance: sc(70, "Education relevance"),
        strengths: ["[Test double] Clear section structure."],
        weaknesses: ["[Test double] Few measurable results."],
        missingSkills: [],
        missingKeywords: [],
        formattingRecommendations: ["[Test double] Use consistent date formats."],
        improvementSuggestions: ["[Test double] Add a measurable result to each role, if you have one."],
      };
    }
    case "jd.extract": {
      const text = String(i.text ?? "");
      const found = KNOWN_SKILLS.filter((k) => text.toLowerCase().includes(k.toLowerCase()));
      return {
        jobTitle: text.split("\n")[0]?.slice(0, 80) || "Custom role",
        seniority: "entry",
        requiredSkills: found.length ? found.slice(0, 6) : ["Communication", "Problem solving"],
        preferredSkills: [],
        requiredTools: [],
        requiredExperience: "",
        educationRequirements: "",
        responsibilities: ["[Test double] Responsibilities extracted by the mock provider."],
        assessmentTopics: found.length ? found.slice(0, 6) : ["Communication", "Problem solving"],
      };
    }
    case "skill.match": {
      const reqs = (i.requirements as { id: string; name: string }[]) ?? [];
      const p = i.profile as CvProfile;
      const have = [...(p?.technicalSkills ?? []), ...(p?.tools ?? []), ...(p?.softSkills ?? [])].map((x) => x.toLowerCase());
      return {
        summary: "[Test double] Match summary from the mock provider.",
        items: reqs.map((r, idx) => {
          const hit = have.some((h) => r.name.toLowerCase().includes(h) || h.includes(r.name.toLowerCase()));
          return { requirementId: r.id, status: hit ? "matched" : idx % 3 === 0 ? "partial" : idx % 3 === 1 ? "missing" : "not_verifiable", evidence: hit ? "Listed in the CV skills." : "Not mentioned in the CV." };
        }),
      };
    }
    case "question.generate":
      return { questions: ((i.slots as Slot[]) ?? []).map(mockQuestion) };
    case "question.review":
      return {
        reviews: ((i.questions as GeneratedQuestion[]) ?? []).map((q) => ({
          slot: q.slot,
          clear: true,
          issue: "",
          solvedOptionIndexes: q.correctOptionIndexes,
          solvedBoolean: q.correctBoolean,
          solvedNumeric: q.numericAnswer,
          confident: true,
        })),
      };
    case "answer.evaluate":
      return {
        evaluations: ((i.items as { questionId: string; rubric: { criterion: string; points: number }[]; answer: string }[]) ?? []).map((it) => {
          const good = it.answer.trim().length >= 40;
          return {
            questionId: it.questionId,
            criteria: it.rubric.map((r) => ({ criterion: r.criterion, awarded: good ? r.points : 0, max: r.points, evidence: good ? it.answer.slice(0, 80) : "Not addressed" })),
            feedback: good ? "[Test double] The answer addressed the task." : "[Test double] The answer was too short to earn marks.",
            confidence: "high",
          };
        }),
      };
    case "readiness.report":
      return {
        headline: "[Test double] Readiness narrative from the mock provider.",
        summary: "[Test double] This narrative is generated by the test provider from the computed facts.",
        strengths: ["[Test double] Strength"],
        risks: ["[Test double] Risk"],
        nextSteps: ["[Test double] Next step"],
      };
    case "roadmap.generate": {
      const comps = ((i.competencies as { name: string }[]) ?? []).map((c) => c.name);
      const resources = (i.resources as { id: string }[]) ?? [];
      return {
        summary: "[Test double] Roadmap from the mock provider.",
        weeks: [1, 2, 3, 4].map((week) => ({
          week,
          theme: `Week ${week}: ${comps[(week - 1) % Math.max(1, comps.length)] ?? "General skills"}`,
          milestone: `Complete week ${week}`,
          tasks: [
            { title: `Study ${comps[(week - 1) % Math.max(1, comps.length)] ?? "core topic"}`, description: "[Test double] Learning task.", type: "learn", competency: comps[(week - 1) % Math.max(1, comps.length)] ?? "", estimatedMinutes: 45, resourceId: week === 1 ? (resources[0]?.id ?? "") : "" },
            { title: `Practice set ${week}`, description: "[Test double] Practice task.", type: "mini_assessment", competency: comps[(week - 1) % Math.max(1, comps.length)] ?? "", estimatedMinutes: 30, resourceId: "not-a-real-id" },
          ],
        })),
      };
    }
    case "interview.questions": {
      const n = Number(i.count ?? 3);
      return {
        questions: Array.from({ length: n }, (_, k) => ({
          question: `[Test double] Interview question ${k + 1} for ${String(i.roleTitle ?? "the role")}: ${phrase(5)}?`,
          category: k % 2 === 0 ? "behavioral" : "technical",
          focus: "Mock focus",
          whatGoodLooksLike: "A specific, structured example.",
        })),
      };
    }
    case "interview.feedback": {
      const len = String(i.answer ?? "").trim().length;
      const s = Math.max(2, Math.min(9, Math.round(len / 40)));
      const d = { score: s, note: "[Test double] Dimension note." };
      const behavioral = i.category === "behavioral" || i.category === "situational";
      return {
        relevance: d,
        clarity: d,
        completeness: d,
        technicalAccuracy: d,
        structure: d,
        examples: d,
        star: { applicable: behavioral, situation: behavioral, task: behavioral, action: behavioral && len > 80, result: false, note: behavioral ? "Add the result you achieved." : "" },
        strengths: ["[Test double] You answered the question asked."],
        improvements: ["[Test double] Add a concrete result."],
        improvedAnswer: `${String(i.answer ?? "").slice(0, 300)} [your result, with a number]`,
      };
    }
    case "cv.improve": {
      const p = i.profile as CvProfile;
      const out: unknown[] = [
        { kind: "summary", experienceIndex: -1, bulletIndex: -1, original: p.summary, suggested: `${p.summary} (clearer wording)`.trim(), rationale: "[Test double] Leads with the strongest fact.", needsUserInput: "" },
      ];
      if (p.experience[0]?.bullets[0]) out.push({ kind: "bullet", experienceIndex: 0, bulletIndex: 0, original: p.experience[0].bullets[0], suggested: `Delivered: ${p.experience[0].bullets[0]}`, rationale: "[Test double] Starts with an action verb.", needsUserInput: "" });
      out.push({ kind: "achievement_prompt", experienceIndex: -1, bulletIndex: -1, original: "", suggested: "", rationale: "[Test double] No measurable result is stated.", needsUserInput: "What measurable result did you achieve in your most recent role?" });
      return { suggestions: out };
    }
    case "role.recommend": {
      const slugs = ((i.slugs as string[]) ?? []).filter((s) => s !== i.exclude).slice(0, 3);
      return { recommendations: slugs.map((roleSlug) => ({ roleSlug, why: "[Test double] Recommended by the mock provider.", transferableSkills: ["Communication"], gaps: ["Role-specific practice"], preparationEffort: "moderate", estimatedWeeks: 8 })) };
    }
    default:
      throw new Error(`Mock provider has no handler for ${task}`);
  }
}

export function mockChat(messages: { role: string; content: string }[], input: unknown): string {
  const last = messages[messages.length - 1]?.content ?? "";
  const ctx = (input ?? {}) as { targetTitle?: string };
  return `[Test double] You asked: "${last.slice(0, 120)}". Your current target role is ${ctx.targetTitle ?? "not set"}. See your [Readiness Report](/dashboard/readiness) for measured results.`;
}
