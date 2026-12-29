import type { BankKind } from "@/lib/db/schema";

/**
 * The question bank's subject taxonomy. This file seeds `question_categories` and
 * `question_subcategories`; after seeding, the database is the source of truth and
 * administrators can add categories and subcategories without code changes.
 *
 * `keywords` are lower-case phrases matched against role requirements and CV skills to decide
 * which bank topics are relevant to a person's target job. Subcategory keywords are specific;
 * category keywords are broad and select the whole category.
 */

export type TaxonomyCategory = {
  slug: string;
  name: string;
  description: string;
  keywords: string[];
  subcategories: { slug: string; name: string; keywords: string[] }[];
};

export const BANK_KINDS: BankKind[] = ["concept", "calculation", "scenario", "case", "interview"];

export const KIND_LABEL: Record<BankKind, string> = {
  concept: "Concept",
  calculation: "Calculation",
  scenario: "Workplace scenario",
  case: "Case study",
  interview: "Interview situation",
};

export const LEVEL_LABEL = { 1: "Beginner", 2: "Intermediate", 3: "Advanced" } as const;

export const TAXONOMY: TaxonomyCategory[] = [
  {
    slug: "excel-office",
    name: "Excel and Microsoft Office",
    description: "Spreadsheet skills, data analysis in Excel, and Word and PowerPoint fundamentals.",
    keywords: ["excel", "spreadsheet", "microsoft office", "ms office", "powerpoint", "word processing"],
    subcategories: [
      { slug: "excel-basics", name: "Excel basics", keywords: ["excel basics", "worksheet", "workbook"] },
      { slug: "excel-formulas", name: "Formulas and functions", keywords: ["formula", "function", "sumif", "if function"] },
      { slug: "excel-lookup", name: "VLOOKUP, XLOOKUP and INDEX-MATCH", keywords: ["lookup", "vlookup", "xlookup", "index match"] },
      { slug: "excel-conditional-counting", name: "COUNTIF, COUNTIFS and conditional summaries", keywords: ["countif", "countifs", "conditional sum"] },
      { slug: "excel-formatting-validation", name: "Conditional formatting and data validation", keywords: ["conditional formatting", "data validation"] },
      { slug: "excel-pivot-charts", name: "Pivot tables and charts", keywords: ["pivot", "chart", "dashboard design", "dashboard", "data visuali"] },
      { slug: "excel-data-cleaning", name: "Data cleaning and spreadsheet analysis", keywords: ["data cleaning", "data preparation", "data analysis", "data clean"] },
      { slug: "excel-scenarios", name: "Practical Excel scenarios", keywords: ["excel scenario", "spreadsheet model"] },
      { slug: "word-powerpoint", name: "Word and PowerPoint fundamentals", keywords: ["word", "powerpoint", "presentation software", "document formatting"] },
    ],
  },
  {
    slug: "accounting",
    name: "Accounting",
    description: "Bookkeeping, double entry, adjustments, reconciliations and financial statements.",
    keywords: ["accounting", "bookkeeping", "ledger", "accounts payable", "accounts receivable", "invoice", "trial balance", "reconciliation", "month-end", "journal"],
    subcategories: [
      { slug: "acc-principles", name: "Accounting principles and concepts", keywords: ["accounting principle", "accounting standard", "ifrs", "gaap", "accounting concept"] },
      { slug: "acc-equation-debit-credit", name: "Accounting equation, debits and credits", keywords: ["double-entry", "double entry", "debit", "credit and debit", "accounting equation", "accounting fundamentals"] },
      { slug: "acc-journal-ledger", name: "Journal entries, ledgers and trial balance", keywords: ["journal", "general ledger", "ledger", "trial balance"] },
      { slug: "acc-financial-statements", name: "Financial statements", keywords: ["financial reporting", "financial statement", "reporting"] },
      { slug: "acc-adjusting-entries", name: "Adjusting entries, accruals and prepayments", keywords: ["adjusting", "accrual", "prepayment", "month-end close", "month-end"] },
      { slug: "acc-depreciation", name: "Depreciation and fixed assets", keywords: ["depreciation", "fixed asset"] },
      { slug: "acc-reconciliation", name: "Bank reconciliation and cash", keywords: ["bank reconciliation", "reconciliation", "cash book"] },
      { slug: "acc-receivables-payables", name: "Accounts receivable and payable", keywords: ["accounts payable", "accounts receivable", "invoice processing", "invoice", "payables", "receivables"] },
      { slug: "acc-inventory", name: "Inventory accounting", keywords: ["inventory", "stock valuation"] },
      { slug: "acc-cash-flow-calcs", name: "Cash flow and basic accounting calculations", keywords: ["cash flow statement", "accounting calculation"] },
    ],
  },
  {
    slug: "finance",
    name: "Finance",
    description: "Financial management, ratios, time value of money, capital budgeting and analysis.",
    keywords: ["finance", "financial", "investment", "valuation", "financial modelling", "financial modeling", "credit", "forecasting", "budgeting"],
    subcategories: [
      { slug: "fin-management", name: "Financial management fundamentals", keywords: ["financial management", "corporate finance", "banking products", "banking"] },
      { slug: "fin-time-value", name: "Time value of money", keywords: ["time value", "financial mathematics", "interest", "annuity", "present value"] },
      { slug: "fin-ratios", name: "Liquidity and profitability ratios", keywords: ["financial ratio", "ratios", "liquidity", "profitability", "ratio analysis"] },
      { slug: "fin-leverage-returns", name: "Debt ratios, ROA and ROE", keywords: ["leverage", "debt ratio", "return on equity", "return on assets", "credit analysis"] },
      { slug: "fin-capital-budgeting", name: "Capital budgeting: NPV, IRR and payback", keywords: ["capital budgeting", "investment appraisal", "npv", "irr", "payback"] },
      { slug: "fin-working-capital", name: "Working capital and cash management", keywords: ["working capital", "cash flow management", "cash management", "cash flow"] },
      { slug: "fin-statement-analysis", name: "Financial statement analysis", keywords: ["financial statement analysis", "statement analysis", "financial analysis"] },
      { slug: "fin-budgeting-forecasting", name: "Budgeting and forecasting", keywords: ["budget", "forecast", "variance analysis", "variance", "financial modelling", "financial modeling"] },
      { slug: "fin-risk-return", name: "Risk, return and investment fundamentals", keywords: ["risk and return", "risk awareness", "risk assessment", "portfolio", "investment fundamentals", "risk"] },
      { slug: "fin-decision-making", name: "Financial decision-making and financing", keywords: ["cost of capital", "financing decision", "financial decision", "break-even", "break even"] },
    ],
  },
  {
    slug: "hr",
    name: "Human Resource Management",
    description: "Recruitment, performance, employee relations, compensation and HR practice.",
    keywords: ["human resource", "hr officer", "hr records", "recruitment", "employee relations", "employment law", "onboarding"],
    subcategories: [
      { slug: "hr-recruitment", name: "Recruitment and selection", keywords: ["recruitment", "selection", "hiring", "interviewing candidates"] },
      { slug: "hr-job-analysis", name: "Job analysis and job descriptions", keywords: ["job analysis", "job description", "job design"] },
      { slug: "hr-training", name: "Training and development", keywords: ["training", "onboarding", "learning and development"] },
      { slug: "hr-performance", name: "Performance management", keywords: ["performance management", "performance appraisal", "appraisal"] },
      { slug: "hr-employee-relations", name: "Employee relations and engagement", keywords: ["employee relations", "engagement", "grievance", "employee engagement"] },
      { slug: "hr-compensation", name: "Compensation, benefits and payroll", keywords: ["compensation", "benefits", "payroll"] },
      { slug: "hr-planning", name: "HR planning and documentation", keywords: ["hr planning", "workforce planning", "hr records", "confidentiality", "hr documentation"] },
      { slug: "hr-org-behavior", name: "Organizational behavior", keywords: ["organizational behavior", "organisational behaviour", "motivation", "team dynamics"] },
      { slug: "hr-labor-law", name: "Labor law fundamentals", keywords: ["employment law", "labor law", "labour law"] },
    ],
  },
  {
    slug: "marketing",
    name: "Marketing",
    description: "Marketing principles, segmentation, branding, digital marketing and analytics.",
    keywords: ["marketing", "campaign", "advertising", "brand", "seo", "social media", "market research"],
    subcategories: [
      { slug: "mkt-principles", name: "Marketing principles and the marketing mix", keywords: ["marketing fundamentals", "marketing mix", "marketing principle", "4ps"] },
      { slug: "mkt-stp", name: "Segmentation, targeting and positioning", keywords: ["segmentation", "targeting", "positioning"] },
      { slug: "mkt-consumer-behavior", name: "Consumer behavior", keywords: ["consumer behavior", "consumer behaviour", "buyer behavior"] },
      { slug: "mkt-branding", name: "Branding", keywords: ["brand communication", "branding", "brand"] },
      { slug: "mkt-digital-seo", name: "Digital marketing and SEO", keywords: ["digital marketing", "seo", "search engine", "digital marketing channels"] },
      { slug: "mkt-social", name: "Social media marketing", keywords: ["social media", "content creation", "content marketing"] },
      { slug: "mkt-research", name: "Market research", keywords: ["market research", "survey design"] },
      { slug: "mkt-advertising", name: "Advertising and promotion", keywords: ["advertising", "promotion", "campaign planning"] },
      { slug: "mkt-crm-analytics", name: "CRM and marketing analytics", keywords: ["campaign analytics", "marketing analytics", "crm", "customer relationship", "customer"] },
    ],
  },
  {
    slug: "business-communication",
    name: "Business Communication",
    description: "Professional writing, workplace communication, meetings, reports and problem-solving.",
    keywords: ["communication", "stakeholder", "business writing", "documentation", "collaboration", "negotiation"],
    subcategories: [
      { slug: "bc-professional", name: "Professional communication principles", keywords: ["business communication", "professional communication", "communication skills"] },
      { slug: "bc-writing-email", name: "Business writing and email etiquette", keywords: ["business writing", "email", "writing"] },
      { slug: "bc-workplace", name: "Workplace and team communication", keywords: ["team communication", "workplace communication", "collaboration", "teamwork", "supplier communication", "vendor coordination", "stakeholder communication", "stakeholder"] },
      { slug: "bc-presentations", name: "Presentation skills", keywords: ["presentation", "public speaking", "analytical storytelling", "storytelling"] },
      { slug: "bc-meetings", name: "Business meetings", keywords: ["meeting"] },
      { slug: "bc-reports", name: "Report writing", keywords: ["report writing", "documentation", "report", "working paper"] },
      { slug: "bc-conflict", name: "Conflict resolution", keywords: ["conflict", "negotiation", "difficult conversation"] },
      { slug: "bc-critical-thinking", name: "Critical thinking and problem-solving", keywords: ["problem structuring", "problem solving", "problem-solving", "critical thinking", "requirements elicitation"] },
    ],
  },
];

export const CATEGORY_SLUGS = TAXONOMY.map((c) => c.slug);
export const SUBCATEGORY_SLUGS = TAXONOMY.flatMap((c) => c.subcategories.map((s) => s.slug));

/**
 * How each stage draws from the bank. Stage 2 builds foundations, stage 3 tests role knowledge
 * and calculations, stage 4 applies them to workplace scenarios and cases, stage 5 practises
 * interview-style situations, and stage 6 mixes everything.
 */
export const STAGE_BANK_CONFIG: Record<string, { kinds: BankKind[]; questionCount: number; timeLimitMinutes: number; baseDifficulty: number }> = {
  foundation: { kinds: ["concept", "calculation"], questionCount: 15, timeLimitMinutes: 20, baseDifficulty: 2 },
  role_skills: { kinds: ["concept", "calculation"], questionCount: 15, timeLimitMinutes: 25, baseDifficulty: 3 },
  applied: { kinds: ["scenario", "case", "calculation"], questionCount: 12, timeLimitMinutes: 25, baseDifficulty: 3 },
  interview: { kinds: ["interview", "scenario"], questionCount: 10, timeLimitMinutes: 15, baseDifficulty: 3 },
  final: { kinds: [], questionCount: 20, timeLimitMinutes: 35, baseDifficulty: 3 },
};

/** Bump when categories, subcategories or their keywords change so existing databases pick them up on the next seed. */
export const TAXONOMY_VERSION = 1;
