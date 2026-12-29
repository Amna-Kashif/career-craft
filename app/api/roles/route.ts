import { userRoute } from "@/lib/actions/run";
import { getRoleLibrary } from "@/lib/services/targets";

/** Searchable role library: ?q=analyst. Public reference data, cached; requires a session. */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 60);
  return userRoute("roles.search", async () => {
    const all = await getRoleLibrary();
    const hits = q ? all.filter((r) => r.title.toLowerCase().includes(q) || r.industry.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)) : all;
    return hits.slice(0, 60);
  });
}
