import type { BankKind, QuestionMix, StageKey } from "./schema";

/**
 * Reference data: role frameworks, stage templates, achievements and verified learning resources.
 * This is platform configuration (editable by administrators afterwards), not user data.
 */

type Req = [name: string, essential: 0 | 1, proficiency: number, kind?: "skill" | "tool", why?: string];

export type SeedRole = { title: string; description: string; requirements: Req[] };
export type SeedIndustry = { name: string; roles: SeedRole[] };

export const SEED_INDUSTRIES: SeedIndustry[] = [
  {
    name: "Finance and Accounting",
    roles: [
      {
        title: "Financial Analyst",
        description: "Analyses financial statements, builds forecasts and supports investment and budgeting decisions.",
        requirements: [
          ["Financial statement analysis", 1, 75, "skill", "Analysts are expected to read and interpret the three statements without supervision."],
          ["Financial ratios", 1, 75, "skill", "Ratios are the everyday language for liquidity, profitability and leverage discussions."],
          ["Financial modelling", 0, 70, "skill", "Forecasts and valuations are delivered as models that others must be able to trust."],
          ["Budgeting and forecasting", 0, 70],
          ["Investment appraisal", 0, 65, "skill", "NPV, IRR and payback underpin capital allocation recommendations."],
          ["Variance analysis", 0, 65],
          ["Spreadsheet proficiency (Excel)", 1, 75, "tool"],
          ["Business communication", 0, 65],
        ],
      },
      {
        title: "Accounts Assistant",
        description: "Supports day-to-day bookkeeping, payables, receivables and reconciliations.",
        requirements: [
          ["Double-entry bookkeeping", 1, 75],
          ["Accounts payable and receivable", 1, 70],
          ["Bank reconciliation", 1, 70],
          ["Invoice processing", 0, 70],
          ["Accounting software", 0, 60, "tool"],
          ["Spreadsheet proficiency (Excel)", 0, 65, "tool"],
          ["Attention to detail", 0, 70],
        ],
      },
      {
        title: "Finance Officer",
        description: "Manages financial records, reporting cycles, budgets and internal controls.",
        requirements: [
          ["Financial reporting", 1, 75],
          ["Budgeting and forecasting", 1, 70],
          ["Internal controls", 0, 65],
          ["Cash flow management", 1, 70],
          ["Month-end close", 0, 65],
          ["Accounting standards (IFRS)", 0, 60],
          ["Spreadsheet proficiency (Excel)", 0, 70, "tool"],
        ],
      },
      {
        title: "Audit Associate",
        description: "Performs audit procedures, tests controls and documents findings.",
        requirements: [
          ["Auditing principles", 1, 75],
          ["Internal controls", 1, 70],
          ["Audit sampling and testing", 0, 65],
          ["Accounting standards (IFRS)", 1, 70],
          ["Risk assessment", 0, 65],
          ["Working paper documentation", 0, 65],
          ["Professional scepticism and ethics", 0, 70],
        ],
      },
      {
        title: "Banking Officer",
        description: "Serves customers, processes banking transactions and supports credit and compliance activities.",
        requirements: [
          ["Banking products and services", 1, 70],
          ["Credit analysis", 0, 65],
          ["KYC and AML compliance", 1, 70],
          ["Customer relationship management", 0, 70],
          ["Financial mathematics", 1, 65],
          ["Risk awareness", 0, 60],
          ["Business communication", 0, 65],
        ],
      },
      {
        title: "Bookkeeper",
        description: "Maintains accurate ledgers, reconciles accounts and prepares trial balances.",
        requirements: [
          ["Double-entry bookkeeping", 1, 80],
          ["General ledger maintenance", 1, 75],
          ["Bank reconciliation", 1, 75],
          ["Trial balance preparation", 0, 70],
          ["Payroll basics", 0, 55],
          ["Accounting software", 0, 65, "tool"],
          ["Attention to detail", 0, 70],
        ],
      },
      {
        title: "Tax Associate",
        description: "Prepares tax computations and returns and supports compliance work.",
        requirements: [
          ["Tax computation", 1, 75],
          ["Tax compliance and filing", 1, 70],
          ["Income tax principles", 1, 70],
          ["Sales tax and VAT", 0, 65],
          ["Accounting fundamentals", 0, 70],
          ["Tax research", 0, 60],
          ["Spreadsheet proficiency (Excel)", 0, 65, "tool"],
        ],
      },
    ],
  },
  {
    name: "Technology",
    roles: [
      {
        title: "Frontend Developer",
        description: "Builds accessible, performant user interfaces for the web.",
        requirements: [
          ["HTML and semantic markup", 1, 75],
          ["CSS and responsive layout", 1, 75],
          ["JavaScript fundamentals", 1, 80, "skill", "Every framework problem eventually becomes a JavaScript problem."],
          ["React", 0, 70, "tool"],
          ["TypeScript", 0, 60, "tool"],
          ["Web accessibility", 0, 60],
          ["Web performance", 0, 55],
          ["Version control (Git)", 0, 65, "tool"],
        ],
      },
      {
        title: "Backend Developer",
        description: "Designs and builds APIs, data models and server-side services.",
        requirements: [
          ["Programming fundamentals", 1, 80],
          ["API design (REST)", 1, 75],
          ["SQL and relational databases", 1, 75],
          ["Authentication and authorization", 0, 65],
          ["Data structures and algorithms", 0, 65],
          ["Testing and debugging", 0, 65],
          ["Application security basics", 0, 60],
          ["Version control (Git)", 0, 65, "tool"],
        ],
      },
      {
        title: "Full Stack Developer",
        description: "Delivers features across the browser, the server and the database.",
        requirements: [
          ["JavaScript fundamentals", 1, 80],
          ["React", 0, 70, "tool"],
          ["API design (REST)", 1, 70],
          ["SQL and relational databases", 1, 70],
          ["CSS and responsive layout", 0, 65],
          ["Authentication and authorization", 0, 60],
          ["Testing and debugging", 0, 65],
          ["Version control (Git)", 0, 65, "tool"],
        ],
      },
      {
        title: "Software Engineer",
        description: "Designs, builds and maintains reliable software systems.",
        requirements: [
          ["Programming fundamentals", 1, 80],
          ["Data structures and algorithms", 1, 75],
          ["Object-oriented design", 0, 65],
          ["Testing and debugging", 1, 70],
          ["System design basics", 0, 60],
          ["SQL and relational databases", 0, 60],
          ["Code review and collaboration", 0, 60],
          ["Version control (Git)", 0, 70, "tool"],
        ],
      },
      {
        title: "Data Analyst",
        description: "Turns raw data into analysis, dashboards and recommendations.",
        requirements: [
          ["SQL and relational databases", 1, 80],
          ["Descriptive statistics", 1, 75],
          ["Data cleaning and preparation", 1, 70],
          ["Data visualisation", 0, 70],
          ["Spreadsheet proficiency (Excel)", 0, 70, "tool"],
          ["Python for data analysis", 0, 55, "tool"],
          ["Analytical storytelling", 0, 65],
        ],
      },
      {
        title: "Business Intelligence Analyst",
        description: "Builds reporting models and dashboards that track business performance.",
        requirements: [
          ["SQL and relational databases", 1, 80],
          ["Data modelling", 1, 70],
          ["Dashboard design", 1, 70],
          ["KPI definition", 0, 65],
          ["BI tools (Power BI or Tableau)", 0, 65, "tool"],
          ["ETL concepts", 0, 55],
          ["Stakeholder communication", 0, 65],
        ],
      },
      {
        title: "UI/UX Designer",
        description: "Researches user needs and designs usable, consistent interfaces.",
        requirements: [
          ["User research", 1, 70],
          ["Interaction design", 1, 75],
          ["Visual design principles", 1, 70],
          ["Wireframing and prototyping", 0, 70],
          ["Usability testing", 0, 65],
          ["Web accessibility", 0, 60],
          ["Design tools (Figma)", 0, 65, "tool"],
        ],
      },
      {
        title: "QA Analyst",
        description: "Plans and executes tests and reports defects to protect product quality.",
        requirements: [
          ["Test case design", 1, 75],
          ["Defect reporting", 1, 70],
          ["Software testing fundamentals", 1, 75],
          ["API testing", 0, 60],
          ["Test automation basics", 0, 55],
          ["SQL and relational databases", 0, 50],
          ["Agile delivery", 0, 55],
        ],
      },
    ],
  },
  {
    name: "Business and Management",
    roles: [
      {
        title: "Business Analyst",
        description: "Elicits requirements, maps processes and frames solutions with stakeholders.",
        requirements: [
          ["Requirements elicitation", 1, 75],
          ["Process modelling", 1, 70],
          ["Stakeholder communication", 1, 70],
          ["Data analysis", 0, 65],
          ["User stories and acceptance criteria", 0, 65],
          ["Problem structuring", 0, 65],
          ["Spreadsheet proficiency (Excel)", 0, 60, "tool"],
        ],
      },
      {
        title: "Project Coordinator",
        description: "Keeps project schedules, risks, documentation and communication on track.",
        requirements: [
          ["Project planning and scheduling", 1, 70],
          ["Risk and issue tracking", 1, 65],
          ["Stakeholder communication", 1, 70],
          ["Meeting and documentation management", 0, 65],
          ["Budget tracking", 0, 55],
          ["Agile delivery", 0, 55],
          ["Project tools", 0, 55, "tool"],
        ],
      },
      {
        title: "HR Officer",
        description: "Supports recruitment, onboarding, employee relations and HR administration.",
        requirements: [
          ["Recruitment and selection", 1, 70],
          ["Employment law basics", 1, 65],
          ["Employee relations", 1, 65],
          ["Onboarding and training", 0, 60],
          ["Performance management", 0, 60],
          ["HR records and confidentiality", 0, 70],
          ["Business communication", 0, 65],
        ],
      },
      {
        title: "Marketing Executive",
        description: "Plans and runs campaigns, creates content and measures performance.",
        requirements: [
          ["Marketing fundamentals", 1, 70],
          ["Digital marketing channels", 1, 70],
          ["Content creation", 0, 65],
          ["Campaign analytics", 1, 65],
          ["Market research", 0, 60],
          ["SEO basics", 0, 55],
          ["Brand communication", 0, 60],
        ],
      },
      {
        title: "Operations Executive",
        description: "Runs and improves day-to-day operational processes and service levels.",
        requirements: [
          ["Process management", 1, 70],
          ["Operational KPIs", 1, 65],
          ["Problem structuring", 1, 65],
          ["Vendor coordination", 0, 60],
          ["Quality and continuous improvement", 0, 60],
          ["Spreadsheet proficiency (Excel)", 0, 65, "tool"],
          ["Business communication", 0, 65],
        ],
      },
      {
        title: "Supply Chain Assistant",
        description: "Supports procurement, inventory control and logistics coordination.",
        requirements: [
          ["Inventory management", 1, 70],
          ["Procurement basics", 1, 65],
          ["Logistics coordination", 1, 65],
          ["Demand planning basics", 0, 55],
          ["Supplier communication", 0, 60],
          ["Spreadsheet proficiency (Excel)", 0, 65, "tool"],
          ["Attention to detail", 0, 65],
        ],
      },
    ],
  },
];

export type SeedStage = {
  key: StageKey;
  position: number;
  title: string;
  description: string;
  objectives: string[];
  questionCount: number;
  timeLimitMinutes: number | null;
  baseDifficulty: number;
  questionMix: QuestionMix;
  questionSource: "bank" | "ai";
  bankKinds: BankKind[];
};

export const SEED_STAGES: SeedStage[] = [
  {
    key: "profile_review",
    position: 1,
    title: "CV and profile review",
    description: "Confirm education, experience, skills, and career goals.",
    objectives: ["Confirm the information extracted from your CV", "Choose a target role or job description", "Review how your CV matches the role requirements"],
    questionCount: 0,
    timeLimitMinutes: null,
    baseDifficulty: 1,
    questionMix: {},
    questionSource: "bank",
    bankKinds: [],
  },
  {
    key: "foundation",
    position: 2,
    title: "Foundation assessment",
    description: "Test basic knowledge required for the selected role.",
    objectives: ["Recall core concepts and terminology", "Apply fundamental rules to straightforward problems", "Show baseline numeracy and reasoning for the role"],
    questionCount: 15,
    timeLimitMinutes: 20,
    baseDifficulty: 2,
    questionMix: { mcq_single: 15 },
    questionSource: "bank",
    bankKinds: ["concept","calculation"],
  },
  {
    key: "role_skills",
    position: 3,
    title: "Role-specific skills",
    description: "Evaluate technical and professional competencies.",
    objectives: ["Demonstrate each required competency for the role", "Explain reasoning, not only final answers", "Handle role-typical tools and techniques"],
    questionCount: 15,
    timeLimitMinutes: 25,
    baseDifficulty: 3,
    questionMix: { mcq_single: 15 },
    questionSource: "bank",
    bankKinds: ["concept","calculation"],
  },
  {
    key: "applied",
    position: 4,
    title: "Applied problem-solving",
    description: "Complete realistic workplace scenarios and case studies.",
    objectives: ["Structure an ambiguous workplace problem", "Select and justify an approach", "Communicate a recommendation with evidence"],
    questionCount: 12,
    timeLimitMinutes: 25,
    baseDifficulty: 3,
    questionMix: { mcq_single: 12 },
    questionSource: "bank",
    bankKinds: ["scenario","case","calculation"],
  },
  {
    key: "interview",
    position: 5,
    title: "Interview readiness",
    description: "Practice role-specific interview questions.",
    objectives: ["Answer role-specific questions clearly", "Use structured examples from your own experience", "Explain technical decisions to a non-specialist"],
    questionCount: 10,
    timeLimitMinutes: 15,
    baseDifficulty: 3,
    questionMix: { mcq_single: 10 },
    questionSource: "bank",
    bankKinds: ["interview","scenario"],
  },
  {
    key: "final",
    position: 6,
    title: "Final readiness assessment",
    description: "Complete a comprehensive assessment and receive a final report.",
    objectives: ["Show consistent performance across every required competency", "Combine knowledge, application and communication under time pressure"],
    questionCount: 20,
    timeLimitMinutes: 35,
    baseDifficulty: 3,
    questionMix: { mcq_single: 20 },
    questionSource: "bank",
    bankKinds: [],
  },
];

export const SEED_ACHIEVEMENTS = [
  { key: "foundation_master", title: "Foundation Master", description: "Passed the Foundation assessment with 85% or higher.", criteria: "Foundation stage score ≥ 85%", icon: "layers", position: 1 },
  { key: "role_specialist", title: "Role Specialist", description: "Passed the Role-specific skills assessment.", criteria: "Role-specific skills stage passed", icon: "target", position: 2 },
  { key: "problem_solver", title: "Problem Solver", description: "Passed the Applied problem-solving assessment.", criteria: "Applied problem-solving stage passed", icon: "puzzle", position: 3 },
  { key: "interview_ready", title: "Interview Ready", description: "Passed the Interview readiness stage.", criteria: "Interview readiness stage passed", icon: "mic", position: 4 },
  { key: "consistent_learner", title: "Consistent Learner", description: "Completed learning tasks on five different days.", criteria: "Roadmap tasks completed on 5 distinct days", icon: "calendar-check", position: 5 },
  { key: "skill_improvement_10", title: "Skill Improvement +10", description: "Improved a stage score by 10 points or more on a retake.", criteria: "Retake score ≥ previous best + 10", icon: "trending-up", position: 6 },
  { key: "skill_improvement_25", title: "Skill Improvement +25", description: "Improved a stage score by 25 points or more on a retake.", criteria: "Retake score ≥ previous best + 25", icon: "trending-up", position: 7 },
  { key: "pathway_complete", title: "Pathway Complete", description: "Completed every stage of a readiness pathway.", criteria: "All six stages completed for one target role", icon: "flag", position: 8 },
];

/** Verified, long-lived learning resources. The AI may only reference these by id; it never writes URLs. */
export const SEED_RESOURCES = [
  { title: "MDN: Learn web development", url: "https://developer.mozilla.org/en-US/docs/Learn", provider: "MDN Web Docs", topics: ["html", "css", "javascript", "web", "accessibility", "frontend"] },
  { title: "The Modern JavaScript Tutorial", url: "https://javascript.info/", provider: "javascript.info", topics: ["javascript", "programming"] },
  { title: "React: Learn", url: "https://react.dev/learn", provider: "React", topics: ["react", "frontend"] },
  { title: "TypeScript Handbook", url: "https://www.typescriptlang.org/docs/handbook/intro.html", provider: "TypeScript", topics: ["typescript"] },
  { title: "web.dev: Learn", url: "https://web.dev/learn", provider: "web.dev", topics: ["performance", "accessibility", "css", "html", "web"] },
  { title: "freeCodeCamp curriculum", url: "https://www.freecodecamp.org/learn", provider: "freeCodeCamp", topics: ["programming", "javascript", "python", "sql", "data", "algorithms", "api"] },
  { title: "PostgreSQL Tutorial (official documentation)", url: "https://www.postgresql.org/docs/current/tutorial.html", provider: "PostgreSQL", topics: ["sql", "database", "relational"] },
  { title: "Pro Git book", url: "https://git-scm.com/book/en/v2", provider: "git-scm.com", topics: ["git", "version control"] },
  { title: "Python Tutorial (official documentation)", url: "https://docs.python.org/3/tutorial/", provider: "Python", topics: ["python"] },
  { title: "Khan Academy: Finance and capital markets", url: "https://www.khanacademy.org/economics-finance-domain/core-finance", provider: "Khan Academy", topics: ["finance", "financial", "investment", "banking", "ratios", "accounting", "tax"] },
  { title: "Khan Academy: Statistics and probability", url: "https://www.khanacademy.org/math/statistics-probability", provider: "Khan Academy", topics: ["statistics", "data", "analysis"] },
  { title: "IFRS Foundation: Issued standards", url: "https://www.ifrs.org/issued-standards/list-of-standards/", provider: "IFRS Foundation", topics: ["ifrs", "accounting standards", "reporting", "audit"] },
  { title: "W3C WAI: Accessibility fundamentals", url: "https://www.w3.org/WAI/fundamentals/", provider: "W3C", topics: ["accessibility", "ux", "design"] },
  { title: "Atlassian Agile Coach", url: "https://www.atlassian.com/agile", provider: "Atlassian", topics: ["agile", "project", "user stories", "scrum"] },
  { title: "Google Search Central: SEO Starter Guide", url: "https://developers.google.com/search/docs/fundamentals/seo-starter-guide", provider: "Google", topics: ["seo", "marketing"] },
];

export const DEFAULT_SETTINGS = {
  scoringWeights: { cvRelevance: 15, foundation: 15, roleSkills: 30, applied: 25, interview: 15, final: 0 },
  generationRules: {
    similarityThreshold: 0.72,
    recentQuestionWindow: 150,
    independentReview: true,
    minAcceptedRatio: 0.8,
    practiceQuestionCount: 5,
  },
  usageLimits: { coachMessagesPerDay: 40, generationsPerDay: 20, interviewSessionsPerDay: 8, cvAnalysesPerDay: 10 },
} as const;
