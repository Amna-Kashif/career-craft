import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  assessmentAttempts,
  assessmentResults,
  careerProfiles,
  coachConversations,
  competencyScores,
  cvAnalyses,
  cvs,
  cvVersions,
  generatedQuestions,
  interviewSessions,
  learningRoadmaps,
  notifications,
  readinessReports,
  targetRoles,
  userAchievements,
  userAnswers,
  users,
} from "@/lib/db/schema";
import { recommendRoles, type MatchRequirement } from "@/lib/ai/career";
import { suggestCvImprovements } from "@/lib/ai/cv";
import { applySuggestions, type AcceptedSuggestion } from "@/lib/cv/suggestions";
import { UserFacingError } from "@/lib/cv/extract";
import { consumeLimit } from "@/lib/limits";
import { getSetting } from "@/lib/settings";
import { deleteFile, type StoredFile } from "@/lib/storage";
import { getCompetencyHistory } from "./assessments";
import { getOwnedVersion, saveStudioVersion } from "./cv";
import { audit } from "./platform";
import { getActiveTarget, getRequirementsForTarget, getRoleLibrary } from "./targets";

/* ── CV Improvement Studio ── */

export async function getCvSuggestions(userId: string, versionId: string) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v?.confirmed) throw new UserFacingError("Confirm this CV's extracted profile before asking for improvements.");
  const limits = await getSetting("usageLimits");
  await consumeLimit(userId, "cv_ai", limits.cvAnalysesPerDay, undefined, "You have reached today's limit for CV suggestions. Please come back tomorrow.");
  const target = await getActiveTarget(userId);
  const reqs: MatchRequirement[] = target ? (await getRequirementsForTarget(target)).map((r) => ({ id: r.id, name: r.name, kind: r.kind, importance: r.importance })) : [];
  return suggestCvImprovements({ profile: v.confirmed, role: target ? { title: target.title, requirements: reqs } : null, userId });
}

export type { AcceptedSuggestion };

export async function saveImprovedCv(userId: string, versionId: string, accepted: AcceptedSuggestion[]) {
  const v = await getOwnedVersion(userId, versionId);
  if (!v?.confirmed) throw new UserFacingError("That CV version could not be found.");
  if (accepted.length === 0) throw new UserFacingError("Accept at least one suggestion before saving a new version.");
  return saveStudioVersion(userId, versionId, applySuggestions(v.confirmed, accepted));
}

/* ── Career role recommendations ── */

export async function generateRecommendations(userId: string) {
  const [profile] = await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId));
  if (!profile?.confirmedProfile) throw new UserFacingError("Upload a CV and confirm your profile first, so recommendations are based on your real background.");
  const limits = await getSetting("usageLimits");
  await consumeLimit(userId, "cv_ai", limits.cvAnalysesPerDay, undefined, "You have reached today's limit for AI recommendations. Please come back tomorrow.");
  const target = await getActiveTarget(userId);
  const library = await getRoleLibrary();
  const withReqs = await Promise.all(
    library.map(async (r) => ({ slug: r.slug, title: r.title, industry: r.industry, requirements: (await getRequirementsForTarget({ jobRoleId: r.id, jobDescriptionId: null })).slice(0, 8).map((q) => q.name) })),
  );
  const measured = target ? Object.entries(await getCompetencyHistory(userId, target.id)).map(([competency, h]) => ({ competency, percent: h.percent })) : [];
  const currentSlug = target?.jobRoleId ? (library.find((l) => l.id === target.jobRoleId)?.slug ?? null) : null;
  const items = await recommendRoles({
    profile: profile.confirmedProfile,
    interests: profile.interests ?? "",
    preferences: [profile.preferredIndustry ? `Preferred industry: ${profile.preferredIndustry}` : "", profile.objective ? `Objective: ${profile.objective}` : ""].filter(Boolean).join("\n"),
    measured,
    library: withReqs,
    currentTargetSlug: currentSlug,
    userId,
  });
  if (items.length === 0) throw new UserFacingError("No suitable recommendations were produced. Add more detail to your profile or interests and try again.");
  await db.update(careerProfiles).set({ recommendations: { generatedAt: new Date().toISOString(), items } }).where(eq(careerProfiles.userId, userId));
  return items;
}

/* ── Data export and account deletion ── */

export async function exportAccountData(userId: string) {
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt }).from(users).where(eq(users.id, userId));
  const attempts = await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.userId, userId));
  return {
    exportedAt: new Date().toISOString(),
    notice: "This file contains the personal data CareerCraft AI stores for your account.",
    account: user,
    careerProfile: (await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)))[0] ?? null,
    cvs: await db.select().from(cvs).where(eq(cvs.userId, userId)),
    cvVersions: (await db.select().from(cvVersions).where(eq(cvVersions.userId, userId))).map(({ storageKey: _k, storageDriver: _d, ...rest }) => rest),
    cvAnalyses: await db.select().from(cvAnalyses).where(eq(cvAnalyses.userId, userId)),
    targetRoles: await db.select().from(targetRoles).where(eq(targetRoles.userId, userId)),
    assessmentAttempts: attempts,
    // Questions from attempts that are still open are withheld so answer keys are not exposed early.
    questions: (await db.select().from(generatedQuestions).where(eq(generatedQuestions.userId, userId))).filter((q) => attempts.find((a) => a.id === q.attemptId)?.status === "graded"),
    answers: await db.select().from(userAnswers).where(eq(userAnswers.userId, userId)),
    results: await db.select().from(assessmentResults).where(eq(assessmentResults.userId, userId)),
    competencyScores: await db.select().from(competencyScores).where(eq(competencyScores.userId, userId)),
    readinessReports: await db.select().from(readinessReports).where(eq(readinessReports.userId, userId)).orderBy(desc(readinessReports.createdAt)),
    learningRoadmaps: await db.query.learningRoadmaps.findMany({ where: eq(learningRoadmaps.userId, userId), with: { tasks: true } }),
    interviewSessions: await db.query.interviewSessions.findMany({ where: eq(interviewSessions.userId, userId), with: { responses: true } }),
    coachConversations: await db.query.coachConversations.findMany({ where: eq(coachConversations.userId, userId), with: { messages: true } }),
    achievements: await db.select().from(userAchievements).where(eq(userAchievements.userId, userId)),
    notifications: await db.select().from(notifications).where(eq(notifications.userId, userId)),
  };
}

/** Removes stored CV files first, then the user row; every dependent table cascades. */
export async function deleteAccount(userId: string) {
  const files = await db.select({ storageDriver: cvVersions.storageDriver, storageKey: cvVersions.storageKey }).from(cvVersions).where(eq(cvVersions.userId, userId));
  for (const f of files) {
    if (f.storageDriver && f.storageKey) await deleteFile({ driver: f.storageDriver as StoredFile["driver"], key: f.storageKey });
  }
  await db.delete(users).where(eq(users.id, userId));
  await audit(null, "account.delete", "user", userId, { files: files.length });
}
