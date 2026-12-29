"use server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { assertUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { careerProfiles, users } from "@/lib/db/schema";
import { fail, ok, type ActionResult } from "@/lib/utils";

const EXPERIENCE_LEVELS = ["Student", "Fresh graduate", "Entry-level", "Intermediate", "Experienced professional"] as const;
const LANGUAGES = ["English", "Urdu", "Arabic", "French", "Spanish"] as const;

/** Optional free text: trimmed, length-capped, and stored as null when empty. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .nullish()
    .transform((v) => (v ? v : null));

const onboardingSchema = z.object({
  name: z.string().trim().min(1, "Enter your full name.").max(100, "Use at most 100 characters for your name."),
  experienceLevel: z.enum(EXPERIENCE_LEVELS, "Select your experience level."),
  educationLevel: optionalText(120),
  currentField: optionalText(120),
  targetRoleText: optionalText(120),
  preferredIndustry: optionalText(120),
  language: z
    .string()
    .trim()
    .nullish()
    .transform((v) => v || "English")
    .pipe(z.enum(LANGUAGES, "Select a supported assessment language.")),
  objective: optionalText(600),
});

export async function completeOnboarding(input: unknown): Promise<ActionResult<{ next: string }>> {
  let user;
  try {
    user = await assertUser();
  } catch {
    return fail("You need to sign in to continue.", "unauthorized");
  }

  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Please check the form and try again.", "invalid");
  }
  const { name, ...profile } = parsed.data;

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(careerProfiles)
        .values({ userId: user.id, ...profile })
        .onConflictDoUpdate({ target: careerProfiles.userId, set: { ...profile, updatedAt: new Date() } });
      await tx.update(users).set({ name, onboardedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, user.id));
    });
  } catch (err) {
    console.error("[onboarding] failed to save profile", err);
    return fail("We could not save your details. Please try again.", "server_error");
  }

  return ok({ next: "/dashboard/cvs?welcome=1" });
}
