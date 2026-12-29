import { errorMessage } from "@/lib/actions/run";
import { assertUser } from "@/lib/auth/session";
import { exportAccountData } from "@/lib/services/account";
import { audit } from "@/lib/services/platform";

/** Downloads everything stored for the signed-in account as JSON. */
export async function GET() {
  try {
    const user = await assertUser();
    const data = await exportAccountData(user.id);
    await audit(user.id, "account.export", "user", user.id);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="careercraft-data-${new Date().toISOString().slice(0, 10)}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    const m = errorMessage(e);
    return Response.json({ ok: false, error: m.message }, { status: m.status });
  }
}
