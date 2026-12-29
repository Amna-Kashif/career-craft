import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { AnnouncementManager } from "@/components/admin/announcements";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { announcements } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Announcements" };

export default async function AdminAnnouncementsPage() {
  await requireAdmin();
  const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(100);
  return (
    <>
      <PageHeader eyebrow="Administration" title="Announcements" description="Short notices shown on users' dashboards while they are active." />
      <AnnouncementManager rows={rows.map((a) => ({ id: a.id, title: a.title, body: a.body, isActive: a.isActive, createdAt: a.createdAt.toISOString() }))} />
    </>
  );
}
