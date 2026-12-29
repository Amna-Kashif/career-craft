import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { CvProfile } from "@/lib/ai/schemas";

/** Minimal PDF layout helper (A4, standard fonts) for report and CV exports. */

const A4: [number, number] = [595.28, 841.89];
const M = 52;
const GREEN = rgb(0.094, 0.239, 0.208);
const INK = rgb(0.125, 0.157, 0.137);
const MUTED = rgb(0.408, 0.451, 0.427);
const GOLD = rgb(0.71, 0.569, 0.322);
const RULE = rgb(0.867, 0.863, 0.827);

// Standard PDF fonts cover WinAnsi only; replace anything else so drawing never throws.
const safe = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u25CF]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");

export class Doc {
  private page!: PDFPage;
  private y = 0;
  private constructor(private pdf: PDFDocument, private regular: PDFFont, private bold: PDFFont, private serif: PDFFont, private footer: string) {}

  static async create(footer: string) {
    const pdf = await PDFDocument.create();
    const d = new Doc(pdf, await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold), await pdf.embedFont(StandardFonts.TimesRoman), footer);
    d.newPage();
    return d;
  }

  private newPage() {
    this.page = this.pdf.addPage(A4);
    this.y = A4[1] - M;
    this.page.drawText(safe(this.footer), { x: M, y: 28, size: 7.5, font: this.regular, color: MUTED });
  }

  private ensure(h: number) {
    if (this.y - h < M + 10) this.newPage();
  }

  private wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const out: string[] = [];
    for (const para of safe(text).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(test, size) > width && line) {
          out.push(line);
          line = word;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  }

  space(h = 10) {
    this.y -= h;
    return this;
  }

  title(text: string, eyebrow?: string) {
    if (eyebrow) {
      this.ensure(14);
      this.page.drawText(safe(eyebrow.toUpperCase()), { x: M, y: this.y, size: 8, font: this.bold, color: GOLD });
      this.y -= 22;
    }
    for (const line of this.wrap(text, this.serif, 24, A4[0] - 2 * M)) {
      this.ensure(30);
      this.page.drawText(line, { x: M, y: this.y, size: 24, font: this.serif, color: GREEN });
      this.y -= 28;
    }
    return this.space(4);
  }

  heading(text: string) {
    this.ensure(40);
    this.y -= 10;
    this.page.drawText(safe(text.toUpperCase()), { x: M, y: this.y, size: 9, font: this.bold, color: GREEN });
    this.y -= 6;
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: A4[0] - M, y: this.y }, thickness: 0.6, color: RULE });
    this.y -= 14;
    return this;
  }

  text(text: string, opts: { size?: number; bold?: boolean; muted?: boolean; indent?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.regular;
    const indent = opts.indent ?? 0;
    for (const line of this.wrap(text, font, size, A4[0] - 2 * M - indent)) {
      this.ensure(size + 5);
      this.page.drawText(line, { x: M + indent, y: this.y, size, font, color: opts.muted ? MUTED : INK });
      this.y -= size + 4.5;
    }
    return this;
  }

  bullets(items: string[]) {
    for (const item of items.filter((i) => i.trim())) {
      this.ensure(15);
      this.page.drawText("-", { x: M + 4, y: this.y, size: 10, font: this.regular, color: GOLD });
      this.text(item, { indent: 16 });
    }
    return this;
  }

  /** Label, optional bar (0-100) and right-aligned value on one row. */
  row(label: string, value: string, percent?: number | null) {
    this.ensure(20);
    const right = A4[0] - M;
    this.page.drawText(safe(label).slice(0, 60), { x: M, y: this.y, size: 10, font: this.regular, color: INK });
    const vw = this.bold.widthOfTextAtSize(safe(value), 10);
    this.page.drawText(safe(value), { x: right - vw, y: this.y, size: 10, font: this.bold, color: INK });
    if (typeof percent === "number") {
      const x = M + 230;
      const w = right - x - 70;
      this.page.drawRectangle({ x, y: this.y + 1, width: w, height: 5, color: RULE });
      this.page.drawRectangle({ x, y: this.y + 1, width: (w * Math.max(0, Math.min(100, percent))) / 100, height: 5, color: GREEN });
    }
    this.y -= 18;
    return this;
  }

  async bytes() {
    return this.pdf.save();
  }
}

export async function renderCvPdf(name: string, p: CvProfile) {
  const d = await Doc.create("Exported from CareerCraft AI");
  d.title(name || "Curriculum Vitae");
  if (p.summary) d.heading("Professional summary").text(p.summary);
  if (p.experience.length) {
    d.heading("Experience");
    for (const e of p.experience) {
      d.text([e.title, e.organization].filter(Boolean).join(" - "), { bold: true });
      const dates = [e.startDate, e.endDate].filter(Boolean).join(" - ");
      if (dates || e.kind !== "employment") d.text([dates, e.kind !== "employment" ? e.kind : ""].filter(Boolean).join(" · "), { muted: true, size: 9 });
      d.bullets(e.bullets).space(6);
    }
  }
  if (p.education.length) {
    d.heading("Education");
    for (const e of p.education) {
      d.text([e.degree, e.field].filter(Boolean).join(", ") || e.institution, { bold: true });
      d.text([e.institution, [e.startDate, e.endDate].filter(Boolean).join(" - ")].filter(Boolean).join(" · "), { muted: true, size: 9 });
      if (e.details) d.text(e.details);
      d.space(4);
    }
  }
  if (p.technicalSkills.length) d.heading("Technical skills").text(p.technicalSkills.join(", "));
  if (p.tools.length) d.heading("Tools and software").text(p.tools.join(", "));
  if (p.softSkills.length) d.heading("Soft skills").text(p.softSkills.join(", "));
  if (p.projects.length) {
    d.heading("Projects");
    for (const x of p.projects) {
      d.text(x.name, { bold: true });
      if (x.description) d.text(x.description);
      if (x.technologies.length) d.text(x.technologies.join(", "), { muted: true, size: 9 });
      d.space(4);
    }
  }
  if (p.certifications.length) d.heading("Certifications").bullets(p.certifications.map((c) => [c.name, c.issuer, c.date].filter(Boolean).join(" - ")));
  if (p.achievements.length) d.heading("Achievements").bullets(p.achievements);
  if (p.languages.length) d.heading("Languages").text(p.languages.join(", "));
  return d.bytes();
}
