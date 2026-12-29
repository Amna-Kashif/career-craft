import type { Metadata } from "next";
import { asc, desc, isNotNull, sql } from "drizzle-orm";
import { RoleLibrary, type RequirementRow } from "@/components/admin/role-library";
import { PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { industries, jobRoles, roleRequirements, targetRoles } from "@/lib/db/schema";

export const metadata: Metadata = { title: "Role library" };

export default async function AdminRolesPage() {
  await requireAdmin();
  const [industryRows, roleRows, requirementRows, targetCounts] = await Promise.all([
    db.select().from(industries).orderBy(asc(industries.name)),
    db.select().from(jobRoles).orderBy(asc(jobRoles.title)),
    db.select().from(roleRequirements).where(isNotNull(roleRequirements.jobRoleId)).orderBy(desc(roleRequirements.essential), asc(roleRequirements.name)),
    db.select({ roleId: targetRoles.jobRoleId, n: sql<number>`count(*)::int` }).from(targetRoles).where(isNotNull(targetRoles.jobRoleId)).groupBy(targetRoles.jobRoleId),
  ]);

  const byRole = new Map<string, RequirementRow[]>();
  for (const r of requirementRows) {
    if (!r.jobRoleId) continue;
    const list = byRole.get(r.jobRoleId) ?? [];
    list.push({ id: r.id, name: r.name, kind: r.kind, importance: r.importance, essential: r.essential, requiredProficiency: r.requiredProficiency, whyItMatters: r.whyItMatters });
    byRole.set(r.jobRoleId, list);
  }

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Role library"
        description="Add industries and job roles, and define the competency framework each role is assessed against. No code changes are needed: new roles are available to users as soon as they are active."
      />
      <RoleLibrary
        industries={industryRows.map((i) => ({ id: i.id, name: i.name, isActive: i.isActive, roleCount: roleRows.filter((r) => r.industryId === i.id).length }))}
        roles={roleRows.map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          industryId: r.industryId,
          isActive: r.isActive,
          targetCount: targetCounts.find((t) => t.roleId === r.id)?.n ?? 0,
          requirements: byRole.get(r.id) ?? [],
        }))}
      />
    </>
  );
}
