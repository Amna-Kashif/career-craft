import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { accounts, careerProfiles, sessions, users, verificationTokens } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email";

function resolveSecret(): string {
  if (env.authSecret) return env.authSecret;
  if (env.isProd && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("BETTER_AUTH_SECRET is required in production.");
  }
  // Local development only: keep a generated secret on disk so sessions survive restarts.
  try {
    const file = path.resolve(/*turbopackIgnore: true*/ ".data/dev-auth-secret");
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const secret = randomBytes(32).toString("hex");
    fs.writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  } catch {
    return randomBytes(32).toString("hex");
  }
}

export const auth = betterAuth({
  appName: "CareerCraft AI",
  // Production pins the public origin. In development the origin is taken from the request,
  // so the app works on whichever local port it was started on.
  baseURL: env.isProd || env.appUrlExplicit ? env.appUrl : undefined,
  trustedOrigins: env.isProd ? [env.appUrl] : ["http://localhost:*", "http://127.0.0.1:*", env.appUrl],
  secret: resolveSecret(),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: users, session: sessions, account: accounts, verification: verificationTokens },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    requireEmailVerification: env.email.requireVerification,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your CareerCraft AI password",
        title: "Reset your password",
        body: "We received a request to reset your password. This link expires in one hour. If you did not ask for it, you can ignore this email.",
        cta: { label: "Choose a new password", url },
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Verify your email for CareerCraft AI",
        title: "Confirm your email address",
        body: "Confirm this address to secure your account and receive assessment results and roadmap updates.",
        cta: { label: "Verify email", url },
      });
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "user", input: false },
      disabled: { type: "boolean", defaultValue: false, input: false },
      onboardedAt: { type: "date", required: false, input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: { enabled: true, window: 60, max: 30, storage: "memory" },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: { ...user, role: env.adminEmails.includes(user.email.toLowerCase()) ? "admin" : "user" },
        }),
        after: async (user) => {
          await db.insert(careerProfiles).values({ userId: user.id }).onConflictDoNothing();
        },
      },
    },
  },
  advanced: { cookiePrefix: "careercraft" },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
