import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ClipboardList, FileUp, FolderTree, Plus, ShieldCheck } from "lucide-react";
import { BankToggleButton } from "@/components/admin/bank-toggle-button";
import { SectionTitle, TableWrap, Td, Th, Tr, int } from "@/components/admin/table";
import { Badge, Card, CardContent, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { requireAdmin } from "@/lib/auth/session";
import { BANK_KINDS, KIND_LABEL, LEVEL_LABEL } from "@/lib/question-bank/taxonomy";
import { loadTaxonomy } from "@/lib/services/question-bank";
import { getBankStats, listBankQuestions } from "@/lib/services/question-bank-admin";
import { pct } from "@/lib/utils";

export const metadata: Metadata = { title: "Question bank" };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const SOURCE_LABEL: Record<string, string> = { seed: "Seeded", admin: "Admin", import: "Imported" };

export default async function QuestionBankPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 100);
  const category = one(sp.category);
  const subcategory = one(sp.subcategory);
  const difficulty = Number(one(sp.difficulty)) || 0;
  const kind = one(sp.kind);
  const statusRaw = one(sp.status);
  const status = statusRaw === "active" || statusRaw === "inactive" ? statusRaw : "all";
  const source = one(sp.source);
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  const [stats, taxonomy, list] = await Promise.all([
    getBankStats(),
    loadTaxonomy({ includeInactive: true }),
    listBankQuestions({
      q,
      categorySlug: category || undefined,
      subcategorySlug: subcategory || undefined,
      difficulty: difficulty >= 1 && difficulty <= 3 ? difficulty : undefined,
      kind: kind || undefined,
      status,
      source: source || undefined,
      page,
    }),
  ]);

  const neverServed = stats.perCategory.reduce((s, c) => s + c.neverServed, 0);
  const kindTotals = BANK_KINDS.map((k) => ({ kind: k, n: stats.perCategory.reduce((s, c) => s + c.kinds[k], 0) }));
  const maxKind = Math.max(1, ...kindTotals.map((k) => k.n));
  const filtersOn = Boolean(q || category || subcategory || difficulty || kind || source || status !== "all");

  const pageHref = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (category) u.set("category", category);
    if (subcategory) u.set("subcategory", subcategory);
    if (difficulty) u.set("difficulty", String(difficulty));
    if (kind) u.set("kind", kind);
    if (status !== "all") u.set("status", status);
    if (source) u.set("source", source);
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return `/admin/question-bank${s ? `?${s}` : ""}`;
  };

  const thin = stats.roleCoverage.filter((r) => r.questions <= 10).length;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Question bank"
        description="The vetted multiple-choice questions behind every assessment and practice set. Learners are served from this bank with no AI call; edits here apply to future attempts only."
        actions={
          <>
            <Button asChild>
              <Link href="/admin/question-bank/new">
                <Plus aria-hidden /> New question
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/question-bank/import">
                <FileUp aria-hidden /> Import
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/question-bank/categories">
                <FolderTree aria-hidden /> Categories
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/question-bank/quality">
                <ShieldCheck aria-hidden /> Quality &amp; duplicates
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Total questions" value={int(stats.total)} hint={`${int(stats.inactive)} inactive`} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Active questions" value={int(stats.active)} hint="Eligible to be served to learners" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Times served" value={int(stats.served)} hint="Across active questions, all time" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Never served" value={int(neverServed)} hint="Active questions no learner has seen yet" />
          </CardContent>
        </Card>
      </div>

      <section className="mt-10">
        <SectionTitle title="Coverage by category" description="Active questions per category, split by level. Accuracy is correct answers divided by times served." />
        {stats.perCategory.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No categories yet" description="Categories appear once the bank is seeded. You can also add one on the Categories page." />
        ) : (
          <TableWrap label="Questions per category">
            <thead>
              <tr>
                <Th>Category</Th>
                <Th className="text-right">Active</Th>
                <Th className="min-w-56">Level mix</Th>
                <Th className="text-right">Served</Th>
                <Th className="text-right">Accuracy</Th>
                <Th className="text-right">Never served</Th>
              </tr>
            </thead>
            <tbody>
              {stats.perCategory.map((c) => {
                const total = c.beginner + c.intermediate + c.advanced;
                return (
                  <Tr key={c.id}>
                    <Td className="font-semibold">
                      <Link href={`/admin/question-bank?category=${c.slug}`} className="hover:underline">
                        {c.name}
                      </Link>
                      {!c.isActive && (
                        <Badge tone="neutral" className="ml-2">
                          Inactive
                        </Badge>
                      )}
                    </Td>
                    <Td className="tnum text-right">{int(c.active)}</Td>
                    <Td>
                      {total === 0 ? (
                        <span className="text-xs text-muted-foreground">No active questions</span>
                      ) : (
                        <>
                          <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${c.beginner} beginner, ${c.intermediate} intermediate, ${c.advanced} advanced`}>
                            <div className="bg-sage" style={{ width: `${(c.beginner / total) * 100}%` }} />
                            <div className="bg-primary" style={{ width: `${(c.intermediate / total) * 100}%` }} />
                            <div className="bg-gold" style={{ width: `${(c.advanced / total) * 100}%` }} />
                          </div>
                          <p className="tnum mt-1 text-[11px] text-muted-foreground">
                            {c.beginner} beginner · {c.intermediate} intermediate · {c.advanced} advanced
                          </p>
                        </>
                      )}
                    </Td>
                    <Td className="tnum text-right">{int(c.served)}</Td>
                    <Td className="tnum text-right">{c.accuracy === null ? "—" : pct(c.accuracy, 1)}</Td>
                    <Td className="tnum text-right">{int(c.neverServed)}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-sage" aria-hidden /> Beginner
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-primary" aria-hidden /> Intermediate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-gold" aria-hidden /> Advanced
          </span>
        </p>
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section>
          <SectionTitle title="Question kinds" description="Active questions by kind." />
          <Card>
            <CardContent className="space-y-3 pt-5 sm:pt-6">
              {kindTotals.map((k) => (
                <div key={k.kind}>
                  <div className="flex justify-between text-sm">
                    <span>{KIND_LABEL[k.kind]}</span>
                    <span className="tnum font-semibold">{int(k.n)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${KIND_LABEL[k.kind]}: ${k.n}`}>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(k.n / maxKind) * 100}%` }} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        <section>
          <SectionTitle title="Role coverage" description="Active questions tagged to each active role, fewest first. Roles with 10 or fewer are flagged." />
          {stats.roleCoverage.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No active roles" description="Add roles in the Role library to see how well the bank covers them." />
          ) : (
            <>
              {thin > 0 && (
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-warning">
                  <AlertTriangle className="size-3.5" aria-hidden /> {thin} {thin === 1 ? "role has" : "roles have"} 10 or fewer tagged questions.
                </p>
              )}
              <div className="max-h-[340px] overflow-y-auto rounded-lg border border-border bg-card shadow-soft">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="sticky top-0">
                    <tr>
                      <Th>Role</Th>
                      <Th className="text-right">Questions</Th>
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.roleCoverage.map((r) => (
                      <Tr key={r.roleId}>
                        <Td className="py-2">{r.title}</Td>
                        <Td className="tnum py-2 text-right">{int(r.questions)}</Td>
                        <Td className="py-2">{r.questions === 0 ? <Badge tone="danger">None</Badge> : r.questions <= 10 ? <Badge tone="warning">Thin</Badge> : <Badge tone="success">Covered</Badge>}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      <section className="mt-10">
        <SectionTitle title="Browse questions" description={`${int(list.total)} ${list.total === 1 ? "question matches" : "questions match"}${filtersOn ? " your filters" : ""}.`} />
        <form method="get" action="/admin/question-bank" className="mb-4 grid gap-3 rounded-lg border border-border bg-card p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="f-q">Search</Label>
            <Input id="f-q" name="q" defaultValue={q} placeholder="Question text, key or explanation" maxLength={100} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-category">Category</Label>
            <Select id="f-category" name="category" defaultValue={category}>
              <option value="">All categories</option>
              {taxonomy.categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-subcategory">Topic</Label>
            <Select id="f-subcategory" name="subcategory" defaultValue={subcategory}>
              <option value="">All topics</option>
              {taxonomy.categories.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {c.subcategories.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-difficulty">Level</Label>
            <Select id="f-difficulty" name="difficulty" defaultValue={difficulty ? String(difficulty) : ""}>
              <option value="">All levels</option>
              {([1, 2, 3] as const).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABEL[l]}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-kind">Kind</Label>
            <Select id="f-kind" name="kind" defaultValue={kind}>
              <option value="">All kinds</option>
              {BANK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-status">Status</Label>
            <Select id="f-status" name="status" defaultValue={status}>
              <option value="all">Active and inactive</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-source">Source</Label>
            <Select id="f-source" name="source" defaultValue={source}>
              <option value="">All sources</option>
              <option value="seed">Seeded</option>
              <option value="admin">Admin</option>
              <option value="import">Imported</option>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit">Apply filters</Button>
            {filtersOn && (
              <Button asChild variant="ghost">
                <Link href="/admin/question-bank">Clear</Link>
              </Button>
            )}
          </div>
        </form>

        {list.rows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={filtersOn ? "No questions match these filters" : "The bank is empty"}
            description={filtersOn ? "Try removing a filter or searching for different words." : "Seed the bank, add a question, or import a file to get started."}
            action={
              <Button asChild>
                <Link href="/admin/question-bank/new">
                  <Plus aria-hidden /> New question
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <TableWrap label="Question bank" className="min-w-0">
              <thead>
                <tr>
                  <Th>Key</Th>
                  <Th>Question</Th>
                  <Th>Category / topic</Th>
                  <Th>Level</Th>
                  <Th>Kind</Th>
                  <Th>Status</Th>
                  <Th>Source</Th>
                  <Th className="text-right">Served</Th>
                  <Th className="text-right">Accuracy</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((r) => (
                  <Tr key={r.id}>
                    <Td className="tnum text-xs whitespace-nowrap text-muted-foreground">{r.externalKey ?? "—"}</Td>
                    <Td className="max-w-md min-w-64">
                      <Link href={`/admin/question-bank/${r.id}`} className="line-clamp-2 hover:underline" title={r.text}>
                        {r.text}
                      </Link>
                    </Td>
                    <Td className="text-xs">
                      <span className="font-semibold">{r.categoryName}</span>
                      <br />
                      <span className="text-muted-foreground">{r.subcategoryName}</span>
                    </Td>
                    <Td className="whitespace-nowrap">{LEVEL_LABEL[(Math.min(3, Math.max(1, r.difficulty)) as 1 | 2 | 3)]}</Td>
                    <Td className="whitespace-nowrap">{KIND_LABEL[r.kind]}</Td>
                    <Td>
                      <Badge tone={r.isActive ? "success" : "neutral"}>{r.isActive ? "Active" : "Inactive"}</Badge>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {SOURCE_LABEL[r.source] ?? r.source}
                      {r.editedByAdmin && r.source === "seed" && <span className="ml-1 text-[11px] text-muted-foreground">(edited)</span>}
                    </Td>
                    <Td className="tnum text-right">{int(r.timesServed)}</Td>
                    <Td className="tnum text-right">{r.timesServed > 0 ? pct((r.timesCorrect / r.timesServed) * 100, 0) : "—"}</Td>
                    <Td>
                      <div className="flex gap-1">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/admin/question-bank/${r.id}`}>Edit</Link>
                        </Button>
                        <BankToggleButton id={r.id} active={r.isActive} />
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </TableWrap>

            <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-3 text-sm">
              <p className="tnum text-muted-foreground">
                Page {list.page} of {list.pages}
              </p>
              <div className="flex gap-2">
                {list.page > 1 ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={pageHref(list.page - 1)}>Previous</Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled>
                    Previous
                  </Button>
                )}
                {list.page < list.pages ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={pageHref(list.page + 1)}>Next</Link>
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
      </section>
    </>
  );
}
