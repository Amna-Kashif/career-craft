import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Minimal stand-in for Next's request scope: the tests control which cookies the "request" carries.
const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(request.cookie ? { cookie: request.cookie } : {}),
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined, getAll: () => [] }),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));

import { adminAction, userAction } from "@/lib/actions/run";
import { auth } from "@/lib/auth";
import { assertAdmin, assertUser, getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { careerProfiles, sessions, users } from "@/lib/db/schema";
import { setupDatabase } from "../helpers/db";

const cookieFrom = (h: Headers) =>
  (h.getSetCookie?.() ?? [h.get("set-cookie") ?? ""])
    .map((c) => c.split(";")[0])
    .filter(Boolean)
    .join("; ");

async function signUp(email: string, name = "Sam Tester") {
  const { headers } = await auth.api.signUpEmail({ body: { name, email, password: "correct-horse-battery" }, returnHeaders: true });
  return cookieFrom(headers);
}

beforeAll(setupDatabase);

describe("authentication", () => {
  let cookie: string;

  it("registers a user with a hashed password, a session and a career profile", async () => {
    cookie = await signUp("sam@example.test");
    expect(cookie).toContain("careercraft.session_token=");
    const [u] = await db.select().from(users).where(eq(users.email, "sam@example.test"));
    expect(u).toMatchObject({ role: "user", disabled: false });
    expect(await db.select().from(careerProfiles).where(eq(careerProfiles.userId, u.id))).toHaveLength(1);
    const dump = JSON.stringify(await db.query.accounts.findMany());
    expect(dump).not.toContain("correct-horse-battery");
  });

  it("rejects short passwords, duplicate emails and wrong credentials", async () => {
    await expect(auth.api.signUpEmail({ body: { name: "X", email: "short@example.test", password: "short" } })).rejects.toThrow();
    await expect(auth.api.signUpEmail({ body: { name: "X", email: "sam@example.test", password: "another-long-password" } })).rejects.toThrow();
    await expect(auth.api.signInEmail({ body: { email: "sam@example.test", password: "wrong-password-here" } })).rejects.toThrow();
    const ok = await auth.api.signInEmail({ body: { email: "sam@example.test", password: "correct-horse-battery" } });
    expect(ok.user.email).toBe("sam@example.test");
  });

  it("resolves the session from the cookie and rejects missing, forged or expired sessions", async () => {
    request.cookie = "";
    expect(await getSessionUser()).toBeNull();
    await expect(assertUser()).rejects.toThrow(/sign in/);
    request.cookie = "careercraft.session_token=forged.value";
    await expect(assertUser()).rejects.toThrow(/sign in/);
    request.cookie = cookie;
    expect((await assertUser()).email).toBe("sam@example.test");
    // Expire the session in the database: the same cookie must stop working.
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    await expect(assertUser()).rejects.toThrow(/sign in/);
    const res = await userAction("test", async () => "should not run");
    expect(res).toMatchObject({ ok: false, code: "auth" });
  });
});

describe("admin authorization", () => {
  it("blocks non-admins from admin actions and allows admins", async () => {
    request.cookie = await signUp("pat@example.test", "Pat Admin");
    const ran = vi.fn(async () => "secret");
    const denied = await adminAction("test", ran);
    expect(denied).toMatchObject({ ok: false, code: "auth", error: expect.stringMatching(/permission/) });
    expect(ran).not.toHaveBeenCalled();
    await expect(assertAdmin()).rejects.toMatchObject({ status: 403 });

    await db.update(users).set({ role: "admin" }).where(eq(users.email, "pat@example.test"));
    request.cookie = cookieFrom((await auth.api.signInEmail({ body: { email: "pat@example.test", password: "correct-horse-battery" }, returnHeaders: true })).headers);
    expect(await adminAction("test", ran)).toEqual({ ok: true, data: "secret" });
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it("locks out disabled accounts even with a valid session", async () => {
    await db.update(users).set({ disabled: true }).where(eq(users.email, "pat@example.test"));
    request.cookie = cookieFrom((await auth.api.signInEmail({ body: { email: "pat@example.test", password: "correct-horse-battery" }, returnHeaders: true })).headers);
    expect(await getSessionUser()).toBeNull();
    expect(await adminAction("test", async () => 1)).toMatchObject({ ok: false, code: "auth" });
  });

  it("never lets a client set its own role at sign-up", async () => {
    await auth.api.signUpEmail({ body: { name: "Eve", email: "eve@example.test", password: "correct-horse-battery", role: "admin" } as never }).catch(() => undefined);
    const [eve] = await db.select().from(users).where(eq(users.email, "eve@example.test"));
    if (eve) expect(eve.role).toBe("user");
  });
});
