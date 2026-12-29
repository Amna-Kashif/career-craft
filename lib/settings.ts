import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { appSettings } from "@/lib/db/schema";
import { DEFAULT_SETTINGS } from "@/lib/db/seed-data";

export type ScoringWeights = { cvRelevance: number; foundation: number; roleSkills: number; applied: number; interview: number; final: number };
export type GenerationRules = {
  similarityThreshold: number;
  recentQuestionWindow: number;
  independentReview: boolean;
  minAcceptedRatio: number;
  practiceQuestionCount: number;
};
export type UsageLimitSettings = { coachMessagesPerDay: number; generationsPerDay: number; interviewSessionsPerDay: number; cvAnalysesPerDay: number };
export type AiOverrides = { model?: string };

type SettingsMap = {
  scoringWeights: ScoringWeights;
  generationRules: GenerationRules;
  usageLimits: UsageLimitSettings;
  aiOverrides: AiOverrides;
};

const defaults: SettingsMap = {
  scoringWeights: { ...DEFAULT_SETTINGS.scoringWeights },
  generationRules: { ...DEFAULT_SETTINGS.generationRules },
  usageLimits: { ...DEFAULT_SETTINGS.usageLimits },
  aiOverrides: {},
};

export async function getSetting<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K]> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
  return { ...defaults[key], ...((row?.value as object) ?? {}) } as SettingsMap[K];
}

export async function setSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]) {
  await db.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
