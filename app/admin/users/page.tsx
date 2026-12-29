import type { Metadata } from "next";
import Link from "next/link";
import { desc, ilike, or, sql } from "drizzle-orm";
import { Search, UsersRound } from "lucide-react";
import { TableWrap, Td, Th, Tr, int } from "@/components/admin/table";
import { UserActions } from "@/components/admin/user-actions";
import { Button } from "@/components/ui/button";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Users" };

const PAGE_SIZE = 25;

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 100);
  const requestedPage = Math.max(1, Math.floor(Number(typeof sp.page === "string" ? sp.page : "1")) || 1);

  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = q ? or(ilike(users.name, pattern), ilike(users.email, pattern)) : undefined;

  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(users).where(where);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);

  // Correlated counts are written with explicit table names: Drizzle drops table prefixes inside sql`` fields of single-table selects.
  // Aggregates only: administrators never see CV content or assessment answers from this screen.
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      emailVerified: users.emailVerified,
      disabled: users.disabled,
      createdAt: users.createdAt,
      cvCount: sql<number>`(select count(*) from "cvs" where "cvs"."user_id" = "users"."id")::int`,
      gradedCount: sql<number>`(select count(*) from "assessment_results" where "assessment_results"."user_id" = "users"."id")::int`,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const href = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (p > 1) params.set("page", String(p));
    const s = params.toString();
    return s ? `/admin/users?${s}` : "/admin/users";
  };
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, page * PAGE_SIZE);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Users" description="Search accounts, change roles, and disable or delete accounts. Only account details and counts are shown here." />

      <form action="/admin/users" method="get" role="search" className="mb-4 flex max-w-xl gap-2">
        <label htmlFor="user-search" className="sr-only">
          Search users by name or email
        </label>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="user-search" name="q" type="search" defaultValue={q} placeholder="Search by name or email" maxLength={100} className="pl-9" />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
        {q && (
          <Button asChild variant="ghost">
            <Link href="/admin/users">Clear</Link>
          </Button>
        )}
      </form>

      <Alert className="mb-5">CV text, CV files and assessment answers are not accessible from the admin area. A single disputed answer can be opened from Disputes, and each such access is recorded in the audit log.</Alert>

      {rows.length === 0 ? (
        <EmptyState icon={UsersRound} title={q ? "No users match that search" : "No users yet"} description={q ? `Nothing matches “${q}”. Check the spelling or search by email address.` : "Accounts appear here as people sign up."} />
      ) : (
        <>
          <TableWrap label="Users">
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th>Status</Th>
                <Th>Joined</Th>
                <Th className="text-right">CVs</Th>
                <Th className="text-right">Graded attempts</Th>
                <Th className="text-right">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <Tr key={u.id}>
                  <Td className="max-w-52 truncate font-semibold">{u.name}</Td>
                  <Td className="max-w-64 truncate text-muted-foreground">{u.email}</Td>
                  <Td>
                    <Badge tone={u.role === "admin" ? "gold" : "neutral"}>{u.role === "admin" ? "Admin" : "User"}</Badge>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={u.emailVerified ? "success" : "warning"}>{u.emailVerified ? "Verified" : "Unverified"}</Badge>
                      {u.disabled && <Badge tone="danger">Disabled</Badge>}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">{formatDate(u.createdAt)}</Td>
                  <Td className="tnum text-right">{int(u.cvCount)}</Td>
                  <Td className="tnum text-right">{int(u.gradedCount)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end">
                      <UserActions user={{ id: u.id, email: u.email, role: u.role, disabled: u.disabled }} isSelf={u.id === admin.id} />
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </TableWrap>

          <nav aria-label="Pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="tnum text-sm text-muted-foreground">
              Showing {int(from)}–{int(to)} of {int(total)} · page {page} of {pages}
            </p>
            <div className="flex gap-2">
              {page > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={href(page - 1)}>Previous</Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  Previous
                </Button>
              )}
              {page < pages ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={href(page + 1)}>Next</Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  Next
                </Button>
              )}
            </div>
          </nav>
        </>
      )}
    </>
  );
}
