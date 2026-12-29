import { errorMessage } from "@/lib/actions/run";
import { assertUser } from "@/lib/auth/session";
import { renderCvPdf } from "@/lib/pdf";
import { getOwnedVersion } from "@/lib/services/cv";
import { readFile, type StoredFile } from "@/lib/storage";

/**
 * Owner-only access to a CV version.
 *   ?format=pdf       → PDF rendered from the confirmed (or studio-improved) profile
 *   ?format=original  → the originally uploaded file, streamed from private storage
 */
export async function GET(request: Request, ctx: { params: Promise<{ versionId: string }> }) {
  try {
    const user = await assertUser();
    const { versionId } = await ctx.params;
    const v = await getOwnedVersion(user.id, versionId);
    if (!v) return Response.json({ ok: false, error: "That CV version could not be found." }, { status: 404 });
    const format = new URL(request.url).searchParams.get("format") ?? "pdf";
    if (format === "original") {
      if (!v.storageKey || !v.storageDriver) return Response.json({ ok: false, error: "This version has no uploaded file." }, { status: 404 });
      const data = await readFile({ driver: v.storageDriver as StoredFile["driver"], key: v.storageKey });
      const name = (v.fileName ?? "cv").replace(/[^\w.\- ]/g, "_");
      return new Response(new Uint8Array(data), {
        headers: { "content-type": v.mimeType ?? "application/octet-stream", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
      });
    }
    const profile = v.confirmed ?? v.parsed;
    if (!profile) return Response.json({ ok: false, error: "This version has no extracted profile yet." }, { status: 400 });
    const bytes = await renderCvPdf(user.name, profile);
    return new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="cv-v${v.versionNo}.pdf"`, "cache-control": "private, no-store" },
    });
  } catch (e) {
    const m = errorMessage(e);
    return Response.json({ ok: false, error: m.message }, { status: m.status });
  }
}
