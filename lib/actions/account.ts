"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { UserFacingError } from "@/lib/cv/extract";
import { db } from "@/lib/db";
import { careerProfiles, defaultNotificationPrefs, notifications, users } from "@/lib/db/schema";
import { deleteAccount } from "@/lib/services/account";
import { userAction } from "./run";

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  educationLevel: opt(120),
  experienceLevel: z.enum(["Student", "Fresh graduate", "Entry-level", "Intermediate", "Experienced professional"]).nullable().optional(),
  currentField: opt(120),
  targetRoleText: opt(120),
  preferredIndustry: opt(120),
  language: z.string().trim().min(1).max(40).default("English"),
  objective: opt(600),
  interests: opt(600),
  studyHoursPerWeek: z.coerce.number().int().min(1).max(40).default(6),
});

export async function updateProfileAction(input: unknown) {
  return userAction("profile.update", async (u) => {
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) throw new UserFacingError(parsed.error.issues[0]?.message ?? "Please check the form and try again.");
    const { name, ...profile } = parsed.data;
    await db.update(users).set({ name }).where(eq(users.id, u.id));
    await db.insert(careerProfiles).values({ userId: u.id, ...profile }).onConflictDoUpdate({ target: careerProfiles.userId, set: profile });
    revalidatePath("/dashboard", "layout");
  });
}

const prefsSchema = z.object({
  email: z.boolean(),
  cvAnalysis: z.boolean(),
  assessments: z.boolean(),
  stageUnlocked: z.boolean(),
  learningReminders: z.boolean(),
  roadmapUpdates: z.boolean(),
  achievements: z.boolean(),
});

export async function updateNotificationPrefsAction(input: unknown) {
  return userAction("prefs.update", async (u) => {
    const parsed = prefsSchema.safeParse(input);
    if (!parsed.success) throw new UserFacingError("Those preferences could not be saved.");
    const prefs = { ...defaultNotificationPrefs, ...parsed.data };
    await db.insert(careerProfiles).values({ userId: u.id, notificationPrefs: prefs }).onConflictDoUpdate({ target: careerProfiles.userId, set: { notificationPrefs: prefs } });
    revalidatePath("/dashboard/settings");
  });
}

/** Marks one notification read, or all when no id is given. */
export async function markNotificationsReadAction(notificationId?: string) {
  return userAction("notifications.read", async (u) => {
    const where = notificationId ? and(eq(notifications.userId, u.id), eq(notifications.id, String(notificationId))) : and(eq(notifications.userId, u.id), isNull(notifications.readAt));
    await db.update(notifications).set({ readAt: new Date() }).where(where);
    revalidatePath("/dashboard", "layout");
  });
}

export async function deleteNotificationAction(notificationId: string) {
  return userAction("notifications.delete", async (u) => {
    await db.delete(notifications).where(and(eq(notifications.userId, u.id), eq(notifications.id, String(notificationId))));
    revalidatePath("/dashboard/notifications");
  });
}

/** Permanently deletes the account, stored CV files and all derived data. Requires typing the account email. */
export async function deleteAccountAction(confirmEmail: string) {
  return userAction("account.delete", async (u) => {
    if (String(confirmEmail).trim().toLowerCase() !== u.email.toLowerCase()) throw new UserFacingError("Type your account email exactly to confirm deletion.");
    await deleteAccount(u.id);
    await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
  });
}
