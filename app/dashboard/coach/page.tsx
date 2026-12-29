import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CoachChat } from "@/components/coach/coach-chat";
import { PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getUsage } from "@/lib/limits";
import { getConversation, listConversations } from "@/lib/services/coach";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "AI Career Coach" };

export default async function CoachPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const user = await requireOnboardedUser();
  const { c } = await searchParams;
  const requestedId = typeof c === "string" && c.length <= 80 ? c : null;

  const [conversations, conversation, used, limits] = await Promise.all([
    listConversations(user.id),
    requestedId ? getConversation(user.id, requestedId) : Promise.resolve(null),
    getUsage(user.id, "coach"),
    getSetting("usageLimits"),
  ]);
  // A stale or foreign id falls back to a clean new conversation.
  if (requestedId && !conversation) redirect("/dashboard/coach");

  return (
    <>
      <PageHeader eyebrow="Practice" title="AI Career Coach" description="Ask questions about your skills, results and next steps. The coach answers from the profile and assessment evidence stored in your account." />
      <CoachChat
        conversations={conversations.map((x) => ({ id: x.id, title: x.title, updatedAt: x.updatedAt.toISOString() }))}
        activeId={conversation?.id ?? null}
        initialMessages={(conversation?.messages ?? []).map((m) => ({ id: m.id, role: m.role, content: m.content }))}
        usage={{ used, max: limits.coachMessagesPerDay }}
      />
    </>
  );
}
