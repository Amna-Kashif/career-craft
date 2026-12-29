"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Alert, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { createCategoryAction, createSubcategoryAction, updateCategoryAction, updateSubcategoryAction } from "@/lib/actions/admin-bank";
import type { ActionResult } from "@/lib/utils";

export type SubRow = { id: string; slug: string; name: string; keywords: string[]; isActive: boolean; questions: number };
export type CatRow = { id: string; slug: string; name: string; description: string; keywords: string[]; isActive: boolean; questions: number; subcategories: SubRow[] };

type Editing = { kind: "category"; row: CatRow } | { kind: "subcategory"; row: SubRow; categoryName: string } | { kind: "new-category" } | { kind: "new-subcategory"; category: CatRow };

export function BankCategoryManager({ categories }: { categories: CatRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [keywords, setKeywords] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (e: Editing) => {
    setError(null);
    if (e.kind === "category") {
      setName(e.row.name);
      setDescription(e.row.description);
      setKeywords(e.row.keywords.join(", "));
      setIsActive(e.row.isActive);
    } else if (e.kind === "subcategory") {
      setName(e.row.name);
      setKeywords(e.row.keywords.join(", "));
      setIsActive(e.row.isActive);
    } else {
      setName("");
      setDescription("");
      setKeywords("");
      setIsActive(true);
    }
    setEditing(e);
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      let res: ActionResult<unknown>;
      let done = "Saved.";
      if (editing.kind === "new-category") {
        res = await createCategoryAction({ name, description, keywords });
        done = "Category added.";
      } else if (editing.kind === "category") {
        res = await updateCategoryAction(editing.row.id, { name, description, keywords, isActive });
        done = "Category saved.";
      } else if (editing.kind === "new-subcategory") {
        res = await createSubcategoryAction({ categorySlug: editing.category.slug, name, keywords });
        done = "Topic added.";
      } else {
        res = await updateSubcategoryAction(editing.row.id, { name, keywords, isActive });
        done = "Topic saved.";
      }
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(done);
      setEditing(null);
      router.refresh();
    } catch {
      setError("The request did not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const isCategory = editing?.kind === "category" || editing?.kind === "new-category";
  const isNew = editing?.kind === "new-category" || editing?.kind === "new-subcategory";
  const title = !editing ? "" : editing.kind === "new-category" ? "New category" : editing.kind === "category" ? "Edit category" : editing.kind === "new-subcategory" ? `New topic in ${editing.category.name}` : "Edit topic";

  return (
    <>
      <div className="mb-6 flex justify-end">
        <Button onClick={() => open({ kind: "new-category" })}>
          <Plus aria-hidden /> New category
        </Button>
      </div>

      <div className="space-y-6">
        {categories.map((c) => (
          <section key={c.id} className="rounded-lg border border-border bg-card shadow-soft">
            <div className="flex flex-wrap items-start gap-3 border-b border-border p-4 sm:p-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-xl font-medium tracking-tight">{c.name}</h2>
                  <Badge tone={c.isActive ? "success" : "neutral"}>{c.isActive ? "Active" : "Inactive"}</Badge>
                  <span className="tnum text-xs text-muted-foreground">
                    {c.questions} {c.questions === 1 ? "question" : "questions"}
                  </span>
                </div>
                {c.description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{c.description}</p>}
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Keywords:</span> {c.keywords.length ? c.keywords.join(", ") : "none"}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => open({ kind: "category", row: c })}>
                <Pencil aria-hidden /> Edit
              </Button>
              <Button size="sm" variant="outline" onClick={() => open({ kind: "new-subcategory", category: c })}>
                <Plus aria-hidden /> Add topic
              </Button>
            </div>
            {c.subcategories.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground sm:p-5">No topics yet. Add one so questions can be filed under this category.</p>
            ) : (
              <ul className="divide-y divide-border">
                {c.subcategories.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {s.name} <span className="ml-1 text-xs font-normal text-muted-foreground">{s.slug}</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground" title={s.keywords.join(", ")}>
                        {s.keywords.length ? s.keywords.join(", ") : "No keywords"}
                      </p>
                    </div>
                    <span className="tnum text-xs text-muted-foreground">
                      {s.questions} {s.questions === 1 ? "question" : "questions"}
                    </span>
                    <Badge tone={s.isActive ? "success" : "neutral"}>{s.isActive ? "Active" : "Inactive"}</Badge>
                    <Button size="sm" variant="ghost" onClick={() => open({ kind: "subcategory", row: s, categoryName: c.name })}>
                      <Pencil aria-hidden /> Edit
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && !busy && setEditing(null)}>
        <DialogContent title={title} description={isCategory ? "Keywords decide which role requirements and CV skills map to this category." : "Keywords decide which role requirements and CV skills map to this topic."}>
          <form className="space-y-4" onSubmit={save}>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="Name" htmlFor="bc-name">
              <Input id="bc-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoFocus />
            </Field>
            {isCategory && (
              <Field label="Description" htmlFor="bc-desc" optional>
                <Textarea id="bc-desc" value={description} maxLength={1000} rows={3} onChange={(e) => setDescription(e.target.value)} />
              </Field>
            )}
            <Field label="Keywords" htmlFor="bc-keywords" hint="Comma-separated, lower case. Leave blank to use the name.">
              <Textarea id="bc-keywords" value={keywords} rows={2} maxLength={1500} onChange={(e) => setKeywords(e.target.value)} />
            </Field>
            {!isNew && (
              <div className="flex items-center gap-3">
                <Switch checked={isActive} onCheckedChange={setIsActive} label={isCategory ? "Category is active" : "Topic is active"} />
                <p className="text-sm">
                  <span className="font-semibold">{isActive ? "Active" : "Inactive"}</span>
                  <span className="block text-xs text-muted-foreground">Inactive items are left out of every new assessment and practice set.</span>
                </p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={name.trim().length < 2}>
                {isNew ? "Add" : "Save"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
