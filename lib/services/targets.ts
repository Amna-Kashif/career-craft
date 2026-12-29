import "server-only";
import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  assessmentPathways,
  assessments,
  assessmentStages,
  careerProfiles,
  industries,
  jobDescriptions,
  jobRoles,
  roleRequirements,
  targetRoles,
  type TargetMatch,
} from "@/lib/db/schema";
import { extractJobDescription, matchSkills } from "@/lib/ai/career";
import { UserFacingError } from "@/lib/cv/extract";
import { enqueueJob } from "@/lib/jobs";
import { computeStageStatuses } from "@/lib/scoring/progression";
import { computeMatchScore } from "@/lib/scoring/readiness";
import { notify } from "./platform";

type Progress = (stage: string, pct: number) => Promise<void>;
type Target = typeof targetRoles.$inferSelect;

const MAX_TARGETS = 8;

/** Public role library. Contains no user data, so it is safe to cache across requests. */
export const getRoleLibrary = unstable_cache(
  async () => {
    const rows = await db
      .select({ id: jobRoles.id, title: jobRoles.title, slug: jobRoles.slug, description: jobRoles.description, industry: industries.name, industrySlug: industries.slug })
      .from(jobRoles)
      .innerJoin(industries, eq(industries.id, jobRoles.industryId))
      .where(and(eq(jobRoles.isActive, true), eq(industries.isActive, true)))
      .orderBy(asc(industries.name), asc(jobRoles.title));
    return rows;
  },
  ["role-library"],
  { tags: ["role-library"], revalidate: 300 },
);

export async function getRequirementsForTarget(target: Pick<Target, "jobRoleId" | "jobDescriptionId">) {
  if (target.jobRoleId) return db.select().from(roleRequirements).where(eq(roleRequirements.jobRoleId, target.jobRoleId)).orderBy(desc(roleRequirements.essential), asc(roleRequirements.name));
  if (target.jobDescriptionId) return db.select().from(roleRequirements).where(eq(roleRequirements.jobDescriptionId, target.jobDescriptionId)).orderBy(desc(roleRequirements.essential), asc(roleRequirements.createdAt));
  return [];
}

export async function getOwnedTarget(userId: string, targetId: string) {
  const [t] = await db.select().from(targetRoles).where(and(eq(targetRoles.id, targetId), eq(targetRoles.userId, userId)));
  return t ?? null;
}

export async function getActiveTarget(userId: string) {
  const [t] = await db.select().from(targetRoles).where(and(eq(targetRoles.userId, userId), eq(targetRoles.isActive, true)));
  return t ?? null;
}

export async function listTargets(userId: string) {
  return db.select().from(targetRoles).where(eq(targetRoles.userId, userId)).orderBy(desc(targetRoles.isActive), desc(targetRoles.createdAt));
}

/** Creates the pathway and one assessment row per stage. Idempotent. */
export async function ensurePathway(userId: string, targetId: string) {
  const [existing] = await db.select().from(assessmentPathways).where(and(eq(assessmentPathways.userId, userId), eq(assessmentPathways.targetId, targetId)));
  const pathway = existing ?? (await db.insert(assessmentPathways).values({ userId, targetId }).onConflictDoNothing().returning())[0] ?? (await db.select().from(assessmentPathways).where(and(eq(assessmentPathways.userId, userId), eq(assessmentPathways.targetId, targetId))))[0];
  const stages = await db.select().from(assessmentStages).orderBy(asc(assessmentStages.position));
  for (const st of stages) {
    await db
      .insert(assessments)
      .values({ pathwayId: pathway.id, userId, stageId: st.id, stageKey: st.key, position: st.position, status: st.position === 1 ? "available" : "locked" })
      .onConflictDoNothing();
  }
  return pathway;
}

/**
 * Server-side source of truth for stage availability. Recomputes every stage's status from
 * which stages have actually been passed; called after anything that could change progression.
 */
export async function syncPathway(userId: string, targetId: string) {
  const pathway = await ensurePathway(userId, targetId);
  const rows = await db
    .select({ a: assessments, title: assessmentStages.title })
    .from(assessments)
    .innerJoin(assessmentStages, eq(assessmentStages.id, assessments.stageId))
    .where(eq(assessments.pathwayId, pathway.id))
    .orderBy(asc(assessments.position));
  const statuses = computeStageStatuses(rows.map((r) => ({ position: r.a.position, title: r.title, passed: r.a.passedAt !== null })));
  const unlocked: { title: string; position: number }[] = [];
  for (const r of rows) {
    const next = statuses.find((s) => s.position === r.a.position)!.status;
    if (next !== r.a.status) {
      await db.update(assessments).set({ status: next }).where(eq(assessments.id, r.a.id));
      if (r.a.status === "locked" && next === "available") unlocked.push({ title: r.title, position: r.a.position });
    }
  }
  return { pathway, unlocked };
}

/** Stage 1 is complete when the user has confirmed their profile and the CV↔role match exists. Its score is the match score. */
export async function syncProfileStage(userId: string, targetId: string) {
  const target = await getOwnedTarget(userId, targetId);
  if (!target) return;
  const pathway = await ensurePathway(userId, targetId);
  const [profile] = await db.select({ at: careerProfiles.profileConfirmedAt }).from(careerProfiles).where(eq(careerProfiles.userId, userId));
  const [stage1] = await db.select().from(assessments).where(and(eq(assessments.pathwayId, pathway.id), eq(assessments.stageKey, "profile_review")));
  if (!stage1) return;
  const complete = Boolean(profile?.at && target.match);
  if (complete) {
    await db
      .update(assessments)
      .set({ passedAt: stage1.passedAt ?? new Date(), bestScore: target.match!.score, lastScore: target.match!.score, attemptsCount: Math.max(1, stage1.attemptsCount) })
      .where(eq(assessments.id, stage1.id));
  } else if (stage1.passedAt && !profile?.at) {
    await db.update(assessments).set({ passedAt: null }).where(eq(assessments.id, stage1.id));
  }
  const { unlocked } = await syncPathway(userId, targetId);
  for (const u of unlocked) {
    await notify(userId, { type: "stage_unlocked", title: `Stage ${u.position} unlocked: ${u.title}`, body: `You can now start “${u.title}” for ${target.title}.`, href: "/dashboard/assessments" });
  }
}

async function activateTarget(userId: string, targetId: string) {
  await db.update(targetRoles).set({ isActive: false }).where(eq(targetRoles.userId, userId));
  await db.update(targetRoles).set({ isActive: true }).where(and(eq(targetRoles.id, targetId), eq(targetRoles.userId, userId)));
}

async function finishTargetCreation(userId: string, targetId: string) {
  await activateTarget(userId, targetId);
  await ensurePathway(userId, targetId);
  const [profile] = await db.select({ p: careerProfiles.confirmedProfile }).from(careerProfiles).where(eq(careerProfiles.userId, userId));
  let jobId: string | null = null;
  if (profile?.p) jobId = (await enqueueJob({ userId, type: "target.match", payload: { targetId }, dedupeKey: `target.match:${targetId}` })).jobId;
  return { targetId, jobId };
}

async function assertTargetQuota(userId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(targetRoles).where(eq(targetRoles.userId, userId));
  if (n >= MAX_TARGETS) throw new UserFacingError(`You can track up to ${MAX_TARGETS} target roles. Remove one first.`);
}

export async function createTargetFromRole(userId: string, jobRoleId: string) {
  const [role] = await db.select().from(jobRoles).where(and(eq(jobRoles.id, jobRoleId), eq(jobRoles.isActive, true)));
  if (!role) throw new UserFacingError("That role is not available.");
  const [dupe] = await db.select({ id: targetRoles.id }).from(targetRoles).where(and(eq(targetRoles.userId, userId), eq(targetRoles.jobRoleId, jobRoleId)));
  if (dupe) {
    await activateTarget(userId, dupe.id);
    return { targetId: dupe.id, jobId: null as string | null };
  }
  await assertTargetQuota(userId);
  const [t] = await db.insert(targetRoles).values({ userId, jobRoleId, title: role.title }).returning({ id: targetRoles.id });
  return finishTargetCreation(userId, t.id);
}

export async function createTargetFromJobDescription(userId: string, rawText: string) {
  const text = rawText.trim();
  if (text.length < 120) throw new UserFacingError("Paste the full job description (at least a few sentences) so its requirements can be extracted.");
  if (text.length > 20_000) throw new UserFacingError("That job description is too long. Paste only the role description and requirements.");
  await assertTargetQuota(userId);
  const parsed = await extractJobDescription(text, userId);
  const requirementNames = new Set<string>();
  const reqs: (typeof roleRequirements.$inferInsert)[] = [];
  const push = (name: string, kind: "skill" | "tool", importance: "required" | "preferred", essential: boolean) => {
    const clean = name.trim().slice(0, 120);
    const key = clean.toLowerCase();
    if (!clean || requirementNames.has(key)) return;
    requirementNames.add(key);
    reqs.push({ name: clean, kind, importance, essential, requiredProficiency: importance === "required" ? 70 : 60 });
  };
  parsed.requiredSkills.forEach((s, i) => push(s, "skill", "required", i < 4));
  parsed.requiredTools.forEach((s) => push(s, "tool", "required", false));
  parsed.preferredSkills.forEach((s) => push(s, "skill", "preferred", false));
  if (reqs.length < 2) parsed.assessmentTopics.forEach((s) => push(s, "skill", "required", false));
  if (reqs.length === 0) throw new UserFacingError("No concrete requirements could be found in that text. Check that you pasted the job description itself.");

  const title = parsed.jobTitle.trim().slice(0, 120) || "Custom role";
  const targetId = await db.transaction(async (tx) => {
    const [jd] = await tx.insert(jobDescriptions).values({ userId, title, rawText: text, parsed }).returning({ id: jobDescriptions.id });
    await tx.insert(roleRequirements).values(reqs.map((r) => ({ ...r, jobDescriptionId: jd.id })));
    const [t] = await tx.insert(targetRoles).values({ userId, jobDescriptionId: jd.id, title }).returning({ id: targetRoles.id });
    return t.id;
  });
  return finishTargetCreation(userId, targetId);
}

export async function setActiveTarget(userId: string, targetId: string) {
  const t = await getOwnedTarget(userId, targetId);
  if (!t) throw new UserFacingError("That target role could not be found.");
  await activateTarget(userId, targetId);
  await ensurePathway(userId, targetId);
  if (!t.match) {
    const [profile] = await db.select({ p: careerProfiles.confirmedProfile }).from(careerProfiles).where(eq(careerProfiles.userId, userId));
    if (profile?.p) return enqueueJob({ userId, type: "target.match", payload: { targetId }, dedupeKey: `target.match:${targetId}` });
  }
  return null;
}

export async function deleteTarget(userId: string, targetId: string) {
  const t = await getOwnedTarget(userId, targetId);
  if (!t) throw new UserFacingError("That target role could not be found.");
  await db.delete(targetRoles).where(eq(targetRoles.id, targetId));
  if (t.jobDescriptionId) await db.delete(jobDescriptions).where(and(eq(jobDescriptions.id, t.jobDescriptionId), eq(jobDescriptions.userId, userId)));
  if (t.isActive) {
    const [other] = await db.select({ id: targetRoles.id }).from(targetRoles).where(eq(targetRoles.userId, userId)).orderBy(desc(targetRoles.createdAt)).limit(1);
    if (other) await activateTarget(userId, other.id);
  }
}

export async function requestTargetMatch(userId: string, targetId: string) {
  const t = await getOwnedTarget(userId, targetId);
  if (!t) throw new UserFacingError("That target role could not be found.");
  const [profile] = await db.select({ p: careerProfiles.confirmedProfile }).from(careerProfiles).where(eq(careerProfiles.userId, userId));
  if (!profile?.p) throw new UserFacingError("Upload a CV and confirm your profile first, so there is something to compare against this role.");
  return enqueueJob({ userId, type: "target.match", payload: { targetId }, dedupeKey: `target.match:${targetId}` });
}

export async function runTargetMatch(userId: string, targetId: string, progress: Progress) {
  const target = await getOwnedTarget(userId, targetId);
  if (!target) throw new UserFacingError("That target role could not be found.");
  const [profile] = await db.select({ p: careerProfiles.confirmedProfile }).from(careerProfiles).where(eq(careerProfiles.userId, userId));
  if (!profile?.p) throw new UserFacingError("Upload a CV and confirm your profile first.");
  await progress("Loading role requirements", 20);
  const requirements = await getRequirementsForTarget(target);
  if (requirements.length === 0) throw new UserFacingError("This role has no requirements configured yet.");
  await progress("Comparing your confirmed profile with the requirements", 50);
  const result = await matchSkills({
    profile: profile.p,
    requirements: requirements.map((r) => ({ id: r.id, name: r.name, kind: r.kind, importance: r.importance })),
    roleTitle: target.title,
    userId,
  });
  const items = result.items.map((i) => {
    const req = requirements.find((r) => r.id === i.requirementId)!;
    return { requirementId: req.id, name: req.name, kind: req.kind, importance: req.importance, status: i.status, evidence: i.evidence };
  });
  const scored = computeMatchScore(items);
  const match: TargetMatch = { score: scored.score, explanation: scored.explanation, summary: result.summary, items, computedAt: new Date().toISOString(), cvVersionId: null };
  await db.update(targetRoles).set({ match }).where(eq(targetRoles.id, targetId));
  await progress("Updating your pathway", 90);
  await syncProfileStage(userId, targetId);
}
