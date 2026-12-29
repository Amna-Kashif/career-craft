import "server-only";
import { AiUnavailableError } from "@/lib/ai/provider";
import { AuthError, assertAdmin, assertUser, type SessionUser } from "@/lib/auth/session";
import { UserFacingError } from "@/lib/cv/extract";
import { LimitError } from "@/lib/limits";
import { logError } from "@/lib/services/platform";
import { fail, ok, type ActionResult } from "@/lib/utils";

export function errorMessage(e: unknown): { message: string; code: string; status: number } {
  if (e instanceof AuthError) return { message: e.message, code: "auth", status: e.status };
  if (e instanceof UserFacingError) return { message: e.message, code: "invalid", status: 400 };
  if (e instanceof LimitError) return { message: e.message, code: "limit", status: 429 };
  if (e instanceof AiUnavailableError) return { message: e.userMessage, code: "ai_unavailable", status: 503 };
  return { message: "Something went wrong. Please try again.", code: "error", status: 500 };
}

/** Every server action runs through this: session re-verified on the server, typed result, safe error text. */
export async function userAction<T>(name: string, fn: (user: SessionUser) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const user = await assertUser();
    return ok(await fn(user));
  } catch (e) {
    const m = errorMessage(e);
    if (m.code === "error") await logError(`action:${name}`, e);
    return fail(m.message, m.code);
  }
}

export async function adminAction<T>(name: string, fn: (admin: SessionUser) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const admin = await assertAdmin();
    return ok(await fn(admin));
  } catch (e) {
    const m = errorMessage(e);
    if (m.code === "error") await logError(`admin:${name}`, e);
    return fail(m.message, m.code);
  }
}

/** Route-handler equivalent: JSON envelope with the right status code. */
export async function userRoute<T>(name: string, fn: (user: SessionUser) => Promise<T>): Promise<Response> {
  try {
    const user = await assertUser();
    return Response.json({ ok: true, data: await fn(user) });
  } catch (e) {
    const m = errorMessage(e);
    if (m.code === "error") await logError(`route:${name}`, e);
    return Response.json({ ok: false, error: m.message, code: m.code }, { status: m.status });
  }
}
