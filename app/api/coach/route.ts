import { z } from "zod";
import { errorMessage } from "@/lib/actions/run";
import { assertUser } from "@/lib/auth/session";
import { sendCoachMessage } from "@/lib/services/coach";
import { logError } from "@/lib/services/platform";

export const maxDuration = 120;

const body = z.object({ conversationId: z.string().max(80).nullable().optional(), message: z.string().min(1).max(2000) });

/**
 * Streams the coach's reply as plain text. The conversation id is returned in the
 * `x-conversation-id` header. A body starting with `[[error]]` carries a user-facing error.
 */
export async function POST(request: Request) {
  try {
    const user = await assertUser();
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ ok: false, error: "Type a question for the coach (up to 2,000 characters)." }, { status: 400 });
    const { stream, conversationId } = await sendCoachMessage(user.id, parsed.data.conversationId ?? null, parsed.data.message);
    return new Response(stream, {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-conversation-id": conversationId },
    });
  } catch (e) {
    const m = errorMessage(e);
    if (m.code === "error") await logError("route:coach", e);
    return Response.json({ ok: false, error: m.message, code: m.code }, { status: m.status });
  }
}
