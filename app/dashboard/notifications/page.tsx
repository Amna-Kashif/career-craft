import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Bell } from "lucide-react";
import { NotificationList } from "@/components/dashboard/notifications/notification-list";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { notifications } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireOnboardedUser();
  const rows = await db
    .select({ id: notifications.id, type: notifications.type, title: notifications.title, body: notifications.body, href: notifications.href, readAt: notifications.readAt, createdAt: notifications.createdAt })
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(100);

  return (
    <>
      <PageHeader
        eyebrow="Notifications"
        title="Notifications"
        description="Updates about your CV analyses, assessments, unlocked stages and roadmap."
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/settings?tab=notifications">Notification settings</Link>
          </Button>
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" description="You will be told here when a CV analysis finishes, assessment results are ready, a stage unlocks or your roadmap changes." action={<Button asChild><Link href="/dashboard">Go to overview</Link></Button>} />
      ) : (
        <NotificationList items={rows} />
      )}
    </>
  );
}
