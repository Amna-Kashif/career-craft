import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { careerProfiles, cvAnalyses, cvs, cvVersions, extractedSkills, targetRoles } from "@/lib/db/schema";
import { analyzeCv, ocrAvailable, ocrPdf, parseCvText } from "@/lib/ai/cv";
import { cvProfileSchema, type CvProfile } from "@/lib/ai/schemas";
import { extractDocumentText, groundProfile, looksScanned, UserFacingError, validateUpload } from "@/lib/cv/extract";
import { env } from "@/lib/env";
import { enqueueJob } from "@/lib/jobs";
import { deleteFile, readFile, storeFile, type StoredFile } from "@/lib/storage";
import { audit, notify } from "./platform";
import { getRequirementsForTarget, syncProfileStage } from "./targets";

type Progress = (stage: string, pct: number) => Promise<void>;

const MAX_CVS = 10;
const MAX_VERSIONS = 12;

export async function createCvUpload(userId: string, input: { fileName: string; mime: string; bytes: Uint8Array; cvId?: string | null }) {
  const check = validateUpload(input.fileName, input.mime, input.bytes, env.maxUploadMb);
  if (!check.ok) throw new UserFacingError(check.error);

  let cvId = input.cvId ?? null;
  if (cvId) {
    const [own] = await db.select({ id: cvs.id }).from(cvs).where(and(eq(cvs.id, cvId), eq(cvs.userId, userId)));
    if (!own) throw new UserFacingError("That CV could not be found.");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cvVersions).where(eq(cvVersions.cvId, cvId));
    if (n >= MAX_VERSIONS) throw new UserFacingError(`A CV can hold up to ${MAX_VERSIONS} versions. Delete an older version first.`);
  } else {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cvs).where(eq(cvs.userId, userId));
    if (n >= MAX_CVS) throw new UserFacingError(`You can keep up to ${MAX_CVS} CVs. Delete one you no longer need first.`);
  }

  const versionId = crypto.randomUUID();
  const stored = await storeFile(userId, versionId, input.fileName, Buffer.from(input.bytes));
  try {
    if (!cvId) {
      const name = input.fileName.replace(/\.(pdf|docx)$/i, "").slice(0, 80) || "My CV";
      const [cv] = await db.insert(cvs).values({ userId, name }).returning({ id: cvs.id });
      cvId = cv.id;
    }
    const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${cvVersions.versionNo}), 0)::int + 1` }).from(cvVersions).where(eq(cvVersions.cvId, cvId));
    await db.insert(cvVersions).values({
      id: versionId,
      cvId,
      userId,
      versionNo: next,
      source: "upload",
      fileName: input.fileName.slice(0, 200),
      mimeType: check.mime,
      sizeBytes: input.bytes.byteLength,
      storageDriver: stored.driver,
      storageKey: stored.key,
      status: "parsing",
    });
  } catch (e) {
    await deleteFile(stored);
    throw e;
  }
  const { jobId } = await enqueueJob({ userId, type: "cv.parse", payload: { cvVersionId: versionId }, dedupeKey: `cv.parse:${versionId}` });
  return { cvId: cvId!, versionId, jobId };
}

export async function getOwnedVersion(userId: string, versionId: string) {
  const [v] = await db.select().from(cvVersions).where(and(eq(cvVersions.id, versionId), eq(cvVersions.userId, userId)));
  return v ?? null;
}

export async function retryCvParse(userId: string, versionId: string) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v || v.source !== "upload") throw new UserFacingError("That CV version could not be found.");
  await db.update(cvVersions).set({ status: "parsing", error: null }).where(eq(cvVersions.id, versionId));
  return enqueueJob({ userId, type: "cv.parse", payload: { cvVersionId: versionId }, dedupeKey: `cv.parse:${versionId}` });
}

export async function runCvParse(userId: string, versionId: string, progress: Progress) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v || !v.storageKey || !v.storageDriver) throw new UserFacingError("The uploaded file could not be found.");
  try {
    await progress("Reading document", 15);
    const bytes = new Uint8Array(await readFile({ driver: v.storageDriver as StoredFile["driver"], key: v.storageKey }));
    const kind = v.mimeType === "application/pdf" ? "pdf" : "docx";
    let text: string;
    try {
      text = await extractDocumentText(bytes, kind);
    } catch {
      throw new UserFacingError("We could not read this file. It may be corrupted or password-protected. Please export a fresh PDF or DOCX and try again.");
    }
    if (looksScanned(text)) {
      if (kind === "pdf" && ocrAvailable()) {
        await progress("Running OCR on scanned pages", 35);
        text = await ocrPdf(bytes, userId);
      }
      if (looksScanned(text)) {
        throw new UserFacingError(
          kind === "pdf"
            ? "This PDF appears to be a scanned image with no selectable text, and OCR is not enabled on this server. Upload a text-based PDF or a DOCX file."
            : "This document contains too little text to analyse.",
        );
      }
    }
    await db.update(cvVersions).set({ extractedText: text.slice(0, 60_000) }).where(eq(cvVersions.id, versionId));
    await progress("Extracting your profile with AI", 55);
    const parsed = await parseCvText(text, userId);
    await progress("Checking extracted details against the document", 90);
    const { profile } = groundProfile(parsed, text);
    await db.update(cvVersions).set({ parsed: profile, status: "review", error: null }).where(eq(cvVersions.id, versionId));
  } catch (e) {
    const message = e instanceof UserFacingError ? e.message : "The AI service could not extract this CV. Your file is saved; please retry.";
    await db.update(cvVersions).set({ status: "failed", error: message }).where(eq(cvVersions.id, versionId));
    throw e;
  }
}

async function replaceExtractedSkills(userId: string, versionId: string, p: CvProfile) {
  await db.delete(extractedSkills).where(eq(extractedSkills.cvVersionId, versionId));
  const rows = [
    ...p.technicalSkills.map((name) => ({ name, category: "technical" as const })),
    ...p.softSkills.map((name) => ({ name, category: "soft" as const })),
    ...p.tools.map((name) => ({ name, category: "tool" as const })),
    ...p.languages.map((name) => ({ name, category: "language" as const })),
    ...p.certifications.map((c) => ({ name: c.name, category: "certification" as const })),
  ].filter((r) => r.name.trim());
  if (rows.length) await db.insert(extractedSkills).values(rows.map((r) => ({ ...r, userId, cvVersionId: versionId })));
}

/** Makes `cvId` the active CV and copies its latest confirmed profile to the career profile. */
async function activate(userId: string, cvId: string) {
  const [latest] = await db
    .select()
    .from(cvVersions)
    .where(and(eq(cvVersions.cvId, cvId), eq(cvVersions.userId, userId), eq(cvVersions.status, "confirmed")))
    .orderBy(desc(cvVersions.versionNo))
    .limit(1);
  if (!latest?.confirmed) throw new UserFacingError("Confirm the extracted profile for this CV before making it active.");
  await db.update(cvs).set({ isActive: false }).where(eq(cvs.userId, userId));
  await db.update(cvs).set({ isActive: true }).where(eq(cvs.id, cvId));
  await db
    .insert(careerProfiles)
    .values({ userId, confirmedProfile: latest.confirmed, profileConfirmedAt: new Date() })
    .onConflictDoUpdate({ target: careerProfiles.userId, set: { confirmedProfile: latest.confirmed, profileConfirmedAt: new Date() } });
  return latest;
}

/** After the confirmed profile changes: re-run CV↔role matching for the active target and refresh analysis. */
async function afterProfileChange(userId: string, versionId: string) {
  const jobsStarted: string[] = [];
  const a = await enqueueJob({ userId, type: "cv.analyze", payload: { cvVersionId: versionId }, dedupeKey: `cv.analyze:${versionId}` });
  jobsStarted.push(a.jobId);
  const [target] = await db.select({ id: targetRoles.id }).from(targetRoles).where(and(eq(targetRoles.userId, userId), eq(targetRoles.isActive, true)));
  if (target) {
    const m = await enqueueJob({ userId, type: "target.match", payload: { targetId: target.id }, dedupeKey: `target.match:${target.id}` });
    jobsStarted.push(m.jobId);
    await syncProfileStage(userId, target.id);
  }
  return jobsStarted;
}

export async function confirmCvVersion(userId: string, versionId: string, input: unknown) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v) throw new UserFacingError("That CV version could not be found.");
  if (v.status !== "review" && v.status !== "confirmed") throw new UserFacingError("This CV is not ready for review yet.");
  const parsed = cvProfileSchema.safeParse(input);
  if (!parsed.success) throw new UserFacingError("Some profile fields are too long or invalid. Please shorten them and try again.");
  const profile = parsed.data;
  await db.update(cvVersions).set({ confirmed: profile, status: "confirmed" }).where(eq(cvVersions.id, versionId));
  await replaceExtractedSkills(userId, versionId, profile);

  const [active] = await db.select({ id: cvs.id }).from(cvs).where(and(eq(cvs.userId, userId), eq(cvs.isActive, true)));
  let becameActive = false;
  if (!active || active.id === v.cvId) {
    await activate(userId, v.cvId);
    becameActive = true;
  }
  const jobIds = becameActive ? await afterProfileChange(userId, versionId) : [(await enqueueJob({ userId, type: "cv.analyze", payload: { cvVersionId: versionId }, dedupeKey: `cv.analyze:${versionId}` })).jobId];
  return { becameActive, jobIds };
}

export async function setActiveCv(userId: string, cvId: string) {
  const [own] = await db.select({ id: cvs.id }).from(cvs).where(and(eq(cvs.id, cvId), eq(cvs.userId, userId)));
  if (!own) throw new UserFacingError("That CV could not be found.");
  const latest = await activate(userId, cvId);
  await afterProfileChange(userId, latest.id);
}

export async function requestCvAnalysis(userId: string, versionId: string) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v?.confirmed) throw new UserFacingError("Confirm the extracted profile before requesting an analysis.");
  return enqueueJob({ userId, type: "cv.analyze", payload: { cvVersionId: versionId }, dedupeKey: `cv.analyze:${versionId}` });
}

export async function runCvAnalysis(userId: string, versionId: string, progress: Progress) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v?.confirmed) throw new UserFacingError("Confirm the extracted profile before requesting an analysis.");
  await progress("Loading target role", 15);
  const [target] = await db.select().from(targetRoles).where(and(eq(targetRoles.userId, userId), eq(targetRoles.isActive, true)));
  const requirements = target ? await getRequirementsForTarget(target) : [];
  await progress("Analysing CV quality and relevance", 45);
  const report = await analyzeCv({
    profile: v.confirmed,
    text: v.extractedText ?? "",
    role: target ? { title: target.title, requirements: requirements.map((r) => ({ name: r.name, importance: r.importance, kind: r.kind })) } : null,
    userId,
  });
  await db.insert(cvAnalyses).values({
    cvVersionId: versionId,
    userId,
    targetId: target?.id ?? null,
    targetTitle: target?.title ?? null,
    qualityScore: report.quality.score,
    atsScore: report.ats.score,
    relevanceScore: report.roleRelevance.score,
    report,
  });
  await notify(userId, { type: "cv_analysis", title: "CV analysis completed", body: `Quality ${Math.round(report.quality.score)} · ATS estimate ${Math.round(report.ats.score)}${target ? ` · Relevance to ${target.title} ${Math.round(report.roleRelevance.score)}` : ""}`, href: `/dashboard/cvs/${v.cvId}` });
}

export async function renameCv(userId: string, cvId: string, name: string) {
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new UserFacingError("Enter a name for this CV.");
  const updated = await db.update(cvs).set({ name: clean }).where(and(eq(cvs.id, cvId), eq(cvs.userId, userId))).returning({ id: cvs.id });
  if (!updated.length) throw new UserFacingError("That CV could not be found.");
}

async function removeFiles(versions: { storageDriver: string | null; storageKey: string | null }[]) {
  for (const v of versions) {
    if (v.storageDriver && v.storageKey) await deleteFile({ driver: v.storageDriver as StoredFile["driver"], key: v.storageKey });
  }
}

/** Deletes the stored files first, then every database row derived from the CV (cascade). */
export async function deleteCv(userId: string, cvId: string) {
  const [cv] = await db.select().from(cvs).where(and(eq(cvs.id, cvId), eq(cvs.userId, userId)));
  if (!cv) throw new UserFacingError("That CV could not be found.");
  const versions = await db.select({ storageDriver: cvVersions.storageDriver, storageKey: cvVersions.storageKey }).from(cvVersions).where(eq(cvVersions.cvId, cvId));
  await removeFiles(versions);
  await db.delete(cvs).where(eq(cvs.id, cvId));
  if (cv.isActive) {
    // Fall back to another confirmed CV, or clear the confirmed profile entirely.
    const [other] = await db
      .select({ cvId: cvVersions.cvId })
      .from(cvVersions)
      .where(and(eq(cvVersions.userId, userId), eq(cvVersions.status, "confirmed")))
      .orderBy(desc(cvVersions.updatedAt))
      .limit(1);
    if (other) await activate(userId, other.cvId);
    else await db.update(careerProfiles).set({ confirmedProfile: null, profileConfirmedAt: null }).where(eq(careerProfiles.userId, userId));
  }
  await audit(userId, "cv.delete", "cv", cvId);
}

export async function deleteCvVersion(userId: string, versionId: string) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v) throw new UserFacingError("That CV version could not be found.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(cvVersions).where(eq(cvVersions.cvId, v.cvId));
  if (n <= 1) return deleteCv(userId, v.cvId);
  await removeFiles([v]);
  await db.delete(cvVersions).where(eq(cvVersions.id, versionId));
  const [cv] = await db.select().from(cvs).where(eq(cvs.id, v.cvId));
  if (cv?.isActive) {
    const [stillConfirmed] = await db.select({ id: cvVersions.id }).from(cvVersions).where(and(eq(cvVersions.cvId, v.cvId), eq(cvVersions.status, "confirmed"))).limit(1);
    if (stillConfirmed) await activate(userId, v.cvId);
    else {
      await db.update(cvs).set({ isActive: false }).where(eq(cvs.id, v.cvId));
      await db.update(careerProfiles).set({ confirmedProfile: null, profileConfirmedAt: null }).where(eq(careerProfiles.userId, userId));
    }
  }
}

/** Saves an edited profile (from the CV Improvement Studio) as a new version of the same CV. */
export async function saveStudioVersion(userId: string, baseVersionId: string, profile: CvProfile) {
  const base = await getOwnedVersion(userId, baseVersionId);
  if (!base) throw new UserFacingError("That CV version could not be found.");
  const parsed = cvProfileSchema.parse(profile);
  const [{ next }] = await db.select({ next: sql<number>`coalesce(max(${cvVersions.versionNo}), 0)::int + 1` }).from(cvVersions).where(eq(cvVersions.cvId, base.cvId));
  if (next > MAX_VERSIONS) throw new UserFacingError(`A CV can hold up to ${MAX_VERSIONS} versions. Delete an older version first.`);
  const [row] = await db
    .insert(cvVersions)
    .values({ cvId: base.cvId, userId, versionNo: next, source: "studio", fileName: null, extractedText: base.extractedText, parsed, confirmed: parsed, status: "confirmed" })
    .returning({ id: cvVersions.id });
  await replaceExtractedSkills(userId, row.id, parsed);
  const [cv] = await db.select().from(cvs).where(eq(cvs.id, base.cvId));
  if (cv?.isActive) {
    await activate(userId, base.cvId);
    await afterProfileChange(userId, row.id);
  }
  return { versionId: row.id, cvId: base.cvId, versionNo: next };
}

export async function listCvs(userId: string) {
  const rows = await db.query.cvs.findMany({
    where: eq(cvs.userId, userId),
    orderBy: [desc(cvs.isActive), desc(cvs.updatedAt)],
    with: {
      versions: {
        orderBy: [desc(cvVersions.versionNo)],
        columns: { id: true, versionNo: true, status: true, source: true, fileName: true, sizeBytes: true, createdAt: true, error: true },
      },
    },
  });
  const versionIds = rows.flatMap((r) => r.versions.map((v) => v.id));
  const analyses = versionIds.length
    ? await db
        .select({ cvVersionId: cvAnalyses.cvVersionId, qualityScore: cvAnalyses.qualityScore, atsScore: cvAnalyses.atsScore, relevanceScore: cvAnalyses.relevanceScore, targetTitle: cvAnalyses.targetTitle, createdAt: cvAnalyses.createdAt })
        .from(cvAnalyses)
        .where(inArray(cvAnalyses.cvVersionId, versionIds))
        .orderBy(desc(cvAnalyses.createdAt))
    : [];
  return rows.map((cv) => ({
    ...cv,
    versions: cv.versions.map((v) => ({ ...v, latestAnalysis: analyses.find((a) => a.cvVersionId === v.id) ?? null })),
  }));
}

export async function getCvDetail(userId: string, cvId: string) {
  const cv = await db.query.cvs.findFirst({
    where: and(eq(cvs.id, cvId), eq(cvs.userId, userId)),
    with: { versions: { orderBy: [desc(cvVersions.versionNo)], with: { analyses: { orderBy: [desc(cvAnalyses.createdAt)] } } } },
  });
  return cv ?? null;
}
