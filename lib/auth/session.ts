import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./index";

export type SessionUser = { id: string; name: string; email: string; role: "user" | "admin"; emailVerified: boolean; onboarded: boolean };

/** Request-scoped session lookup. Every server action and route handler re-verifies through this. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  const u = session.user as typeof session.user & { role?: string; disabled?: boolean; onboardedAt?: Date | null };
  if (u.disabled) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role === "admin" ? "admin" : "user",
    emailVerified: u.emailVerified,
    onboarded: Boolean(u.onboardedAt),
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  return user;
}

export async function requireOnboardedUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.onboarded) redirect("/onboarding");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}

export class AuthError extends Error {
  constructor(public status: 401 | 403 = 401) {
    super(status === 401 ? "You need to sign in to continue." : "You do not have permission to do that.");
  }
}

/** For server actions and route handlers: throws instead of redirecting. */
export async function assertUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError(401);
  return user;
}

export async function assertAdmin(): Promise<SessionUser> {
  const user = await assertUser();
  if (user.role !== "admin") throw new AuthError(403);
  return user;
}
