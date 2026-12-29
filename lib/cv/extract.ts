import type { CvProfile } from "@/lib/ai/schemas";
import { normalizeText } from "@/lib/ai/sanitize";

/** Document text extraction and grounding helpers. No AI, no database. */

export const ALLOWED_TYPES = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
} as const;
export type AllowedMime = keyof typeof ALLOWED_TYPES;

export class UserFacingError extends Error {}

/** Validates by magic bytes as well as by declared type, so a renamed file is rejected. */
export function validateUpload(fileName: string, mime: string, bytes: Uint8Array, maxMb: number): { ok: true; kind: "pdf" | "docx"; mime: AllowedMime } | { ok: false; error: string } {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (bytes.byteLength === 0) return { ok: false, error: "The file is empty." };
  if (bytes.byteLength > maxMb * 1024 * 1024) return { ok: false, error: `The file is larger than ${maxMb} MB. Please upload a smaller file.` };
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05); // PK..
  if (ext === "pdf" && isPdf && (mime === "application/pdf" || mime === "")) return { ok: true, kind: "pdf", mime: "application/pdf" };
  if (ext === "docx" && isZip) return { ok: true, kind: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  if (ext === "doc") return { ok: false, error: "Legacy .doc files are not supported. Save the document as .docx or PDF and upload it again." };
  if ((ext === "pdf" && !isPdf) || (ext === "docx" && !isZip)) return { ok: false, error: "The file content does not match its extension. Please export a fresh PDF or DOCX." };
  return { ok: false, error: "Unsupported file type. Upload a PDF or DOCX file." };
}

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractDocumentText(bytes: Uint8Array, kind: "pdf" | "docx"): Promise<string> {
  if (kind === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    return cleanExtractedText(Array.isArray(text) ? text.join("\n") : text);
  }
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return cleanExtractedText(value);
}

/** A PDF with almost no extractable text is treated as a scanned image. */
export function looksScanned(text: string): boolean {
  return text.replace(/\s/g, "").length < 200;
}

const significant = (s: string) => normalizeText(s).split(" ").filter((w) => w.length >= 3 || /[+#]/.test(w) || /^[a-z]\d?$/.test(w));

/** True when at least one meaningful token of `item` appears in the source text. */
export function isGrounded(item: string, normalizedSource: string): boolean {
  const raw = item.trim().toLowerCase();
  if (!raw) return false;
  if (normalizedSource.includes(normalizeText(raw))) return true;
  const tokens = significant(raw);
  if (tokens.length === 0) return normalizedSource.includes(raw);
  return tokens.some((t) => new RegExp(`(^| )${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(normalizedSource));
}

/**
 * Guard against hallucinated extraction: list items (skills, tools, certifications, languages)
 * that have no textual support in the CV are removed, and entries whose organisation/institution
 * never appears are dropped. The user still reviews everything before it is used.
 */
export function groundProfile(profile: CvProfile, sourceText: string): { profile: CvProfile; removed: string[] } {
  const src = normalizeText(sourceText);
  const removed: string[] = [];
  const keep = (items: string[]) =>
    items.filter((i) => {
      const okay = isGrounded(i, src);
      if (!okay) removed.push(i);
      return okay;
    });
  const dedupe = (items: string[]) => [...new Map(items.map((i) => [i.trim().toLowerCase(), i.trim()])).values()].filter(Boolean);
  return {
    removed,
    profile: {
      ...profile,
      technicalSkills: dedupe(keep(profile.technicalSkills)),
      softSkills: dedupe(keep(profile.softSkills)),
      tools: dedupe(keep(profile.tools)),
      languages: dedupe(keep(profile.languages)),
      certifications: profile.certifications.filter((c) => {
        const okay = isGrounded(c.name, src);
        if (!okay) removed.push(c.name);
        return okay;
      }),
      education: profile.education.filter((e) => {
        const okay = isGrounded(e.institution || e.degree, src);
        if (!okay) removed.push(`${e.degree} ${e.institution}`.trim());
        return okay;
      }),
      experience: profile.experience.filter((e) => {
        const okay = isGrounded(e.organization || e.title, src);
        if (!okay) removed.push(`${e.title} ${e.organization}`.trim());
        return okay;
      }),
    },
  };
}

/** Compact, de-identified digest used to personalise assessments: skills and roles, never names or employers. */
export function profileDigest(p: CvProfile | null | undefined): string {
  if (!p) return "No confirmed CV profile.";
  const lines = [
    p.education.length ? `Education: ${p.education.map((e) => [e.degree, e.field].filter(Boolean).join(" in ")).filter(Boolean).join("; ")}` : "",
    p.experience.length ? `Experience (${p.experience.length} entries): ${p.experience.map((e) => `${e.title} [${e.kind}]`).join("; ")}` : "Experience: none listed",
    p.technicalSkills.length ? `Stated technical skills: ${p.technicalSkills.join(", ")}` : "",
    p.tools.length ? `Stated tools: ${p.tools.join(", ")}` : "",
    p.softSkills.length ? `Stated soft skills: ${p.softSkills.join(", ")}` : "",
    p.certifications.length ? `Certifications: ${p.certifications.map((c) => c.name).join(", ")}` : "",
    p.projects.length ? `Projects: ${p.projects.map((x) => x.name).join(", ")}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}
