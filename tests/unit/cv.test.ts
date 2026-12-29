import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { emptyCvProfile, type CvProfile } from "@/lib/ai/schemas";
import { cleanExtractedText, extractDocumentText, groundProfile, isGrounded, looksScanned, profileDigest, validateUpload } from "@/lib/cv/extract";
import { applySuggestions as applySuggestionsPure } from "@/lib/cv/suggestions";

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);

describe("upload validation", () => {
  it("accepts PDF and DOCX by content, not just by name", () => {
    expect(validateUpload("cv.pdf", "application/pdf", PDF, 5)).toMatchObject({ ok: true, kind: "pdf" });
    expect(validateUpload("CV.DOCX", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP, 5)).toMatchObject({ ok: true, kind: "docx" });
  });

  it("rejects renamed, empty, oversized and unsupported files with clear messages", () => {
    expect(validateUpload("cv.pdf", "application/pdf", ZIP, 5)).toMatchObject({ ok: false, error: expect.stringMatching(/does not match its extension/) });
    expect(validateUpload("malware.exe", "application/octet-stream", PDF, 5)).toMatchObject({ ok: false, error: expect.stringMatching(/Unsupported file type/) });
    expect(validateUpload("cv.doc", "application/msword", ZIP, 5)).toMatchObject({ ok: false, error: expect.stringMatching(/\.docx or PDF/) });
    expect(validateUpload("cv.pdf", "application/pdf", new Uint8Array(0), 5)).toMatchObject({ ok: false, error: expect.stringMatching(/empty/) });
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PDF);
    expect(validateUpload("cv.pdf", "application/pdf", big, 2)).toMatchObject({ ok: false, error: expect.stringMatching(/larger than 2 MB/) });
  });
});

describe("text extraction", () => {
  it("extracts text from a real PDF", async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    page.drawText("Financial Analyst Intern with Excel and SQL experience", { x: 40, y: 700, size: 12, font });
    const text = await extractDocumentText(await pdf.save(), "pdf");
    expect(text).toContain("Financial Analyst Intern");
    expect(looksScanned(text)).toBe(true); // one short line is not enough to analyse
  });

  it("normalises whitespace and control characters", () => {
    expect(cleanExtractedText("A\r\nB\u0000\t\t C\n\n\n\nD ")).toBe("A\nB C\n\nD");
    expect(looksScanned("x".repeat(199))).toBe(true);
    expect(looksScanned("x".repeat(200))).toBe(false);
  });
});

describe("grounding of extracted profiles", () => {
  const source = "Skills: Microsoft Excel, SQL, financial modelling. Worked at Habib Traders as Accounts Assistant. BBA from Lahore School of Economics. C++ and R basics.";
  const profile: CvProfile = {
    ...emptyCvProfile,
    technicalSkills: ["Financial modelling", "Kubernetes", "SQL", "sql"],
    tools: ["Excel", "Tableau", "C++"],
    certifications: [{ name: "CFA Level 1", issuer: "", date: "" }],
    education: [{ institution: "Lahore School of Economics", degree: "BBA", field: "", startDate: "", endDate: "", details: "" }, { institution: "Harvard University", degree: "MBA", field: "", startDate: "", endDate: "", details: "" }],
    experience: [{ title: "Accounts Assistant", organization: "Habib Traders", kind: "employment", startDate: "", endDate: "", bullets: [] }, { title: "CFO", organization: "Globex Corporation", kind: "employment", startDate: "", endDate: "", bullets: [] }],
  };

  it("removes skills, qualifications and employers that the CV text does not support", () => {
    const { profile: g, removed } = groundProfile(profile, source);
    expect(g.technicalSkills).toEqual(["Financial modelling", "sql"]);
    expect(g.tools).toEqual(["Excel", "C++"]);
    expect(g.certifications).toEqual([]);
    expect(g.education.map((e) => e.institution)).toEqual(["Lahore School of Economics"]);
    expect(g.experience.map((e) => e.organization)).toEqual(["Habib Traders"]);
    expect(removed).toEqual(expect.arrayContaining(["Kubernetes", "Tableau", "CFA Level 1", "MBA Harvard University", "CFO Globex Corporation"]));
  });

  it("matches on meaningful tokens only", () => {
    expect(isGrounded("MS Excel", "advanced excel user")).toBe(true);
    expect(isGrounded("Power BI", "sql and python")).toBe(false);
    expect(isGrounded("", "anything")).toBe(false);
  });

  it("builds a de-identified digest without employers or institutions", () => {
    const digest = profileDigest(groundProfile(profile, source).profile);
    expect(digest).toContain("Accounts Assistant");
    expect(digest).toContain("BBA");
    expect(digest).not.toMatch(/Habib|Lahore/);
    expect(profileDigest(null)).toMatch(/No confirmed CV profile/);
  });
});

describe("CV improvement application", () => {
  const p: CvProfile = { ...emptyCvProfile, summary: "Old summary", technicalSkills: ["Excel"], experience: [{ title: "Intern", organization: "X", kind: "internship", startDate: "", endDate: "", bullets: ["Did reports"] }] };
  const s = (o: object) => ({ kind: "summary", experienceIndex: -1, bulletIndex: -1, original: "", suggested: "", rationale: "", needsUserInput: "", ...o }) as never;

  it("applies only accepted rewrites and never adds unconfirmed skills", () => {
    const out = applySuggestionsPure(p, [
      { suggestion: s({ kind: "summary", suggested: "New summary" }) },
      { suggestion: s({ kind: "bullet", experienceIndex: 0, bulletIndex: 0, suggested: "Prepared weekly reports" }) },
      { suggestion: s({ kind: "bullet", experienceIndex: 4, bulletIndex: 0, suggested: "Invented bullet" }) },
      { suggestion: s({ kind: "keyword", suggested: "Power BI" }) },
      { suggestion: s({ kind: "keyword", suggested: "SQL" }), confirmedTrue: true },
      { suggestion: s({ kind: "achievement_prompt" }) },
      { suggestion: s({ kind: "achievement_prompt" }), userText: "Cut month-end close by 2 days" },
    ]);
    expect(out.summary).toBe("New summary");
    expect(out.experience[0].bullets).toEqual(["Prepared weekly reports"]);
    expect(out.experience).toHaveLength(1);
    expect(out.technicalSkills).toEqual(["Excel", "SQL"]);
    expect(out.achievements).toEqual(["Cut month-end close by 2 days"]);
    expect(p.summary).toBe("Old summary"); // input is not mutated
  });
});
