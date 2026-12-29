import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { ScrollText } from "lucide-react";
import { TableWrap, Td, Th, Tr } from "@/components/admin/table";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { auditLogs, users } from "@/lib/db/schema";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit log" };

export default async function AdminAuditPage() {
  await requireAdmin();
  const rows = await db
    .select({ id: auditLogs.id, action: auditLogs.action, entityType: auditLogs.entityType, entityId: auditLogs.entityId, actorId: auditLogs.actorId, actorEmail: users.email, createdAt: auditLogs.createdAt })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(200);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Audit log" description="The latest 200 recorded actions, newest first. Every administrator change and every access to a disputed answer is written here." />
      {rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="Nothing recorded yet" description="Administrator actions appear here as soon as they are taken." />
      ) : (
        <TableWrap label="Audit log">
          <thead>
            <tr>
              <Th>Time</Th>
              <Th>Actor</Th>
              <Th>Action</Th>
              <Th>Entity</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td className="tnum whitespace-nowrap text-muted-foreground">
                  <time dateTime={r.createdAt.toISOString()}>{formatDateTime(r.createdAt)}</time>
                </Td>
                <Td className="max-w-64 truncate">{r.actorEmail ?? <span className="text-muted-foreground">{r.actorId ? "Unknown account" : "System or deleted account"}</span>}</Td>
                <Td className="font-mono text-[13px] whitespace-nowrap">{r.action}</Td>
                <Td>
                  <span className="font-semibold">{r.entityType}</span>
                  {r.entityId && <span className="ml-2 font-mono text-xs text-muted-foreground">{r.entityId.length > 14 ? `${r.entityId.slice(0, 8)}…` : r.entityId}</span>}
                </Td>
              </Tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
