import { requireOnboardedUser } from "@/lib/auth/session";
import { getUnreadCount } from "@/lib/services/dashboard";
import { getActiveTarget } from "@/lib/services/targets";
import { DashboardShell } from "./shell";

/** Server wrapper shared by /dashboard and /interview-studio: verifies the session, then renders the shell. */
export async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOnboardedUser();
  const [unread, target] = await Promise.all([getUnreadCount(user.id), getActiveTarget(user.id)]);
  return (
    <DashboardShell user={{ name: user.name, email: user.email, role: user.role }} unread={unread} targetTitle={target?.title ?? null}>
      {children}
    </DashboardShell>
  );
}
