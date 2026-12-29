"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/interview/confirm-dialog";
import { Alert, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import {
  createIndustryAction,
  createRoleAction,
  deleteRequirementAction,
  deleteRoleAction,
  renameIndustryAction,
  saveRequirementAction,
  setIndustryActiveAction,
  setRoleActiveAction,
  updateRoleAction,
} from "@/lib/actions/admin";
import type { ActionResult } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { SectionTitle } from "./table";

export type IndustryRow = { id: string; name: string; isActive: boolean; roleCount: number };
export type RequirementRow = { id: string; name: string; kind: string; importance: "required" | "preferred"; essential: boolean; requiredProficiency: number; whyItMatters: string };
export type RoleRow = { id: string; title: string; description: string; industryId: string; isActive: boolean; targetCount: number; requirements: RequirementRow[] };

/** Runs an admin action, shows the result and refreshes server data. Returns true on success. */
function useAdminAction() {
  const router = useRouter();
  return async (fn: () => Promise<ActionResult<unknown>>, success: string): Promise<string | null> => {
    try {
      const res = await fn();
      if (!res.ok) return res.error;
      toast.success(success);
      router.refresh();
      return null;
    } catch {
      return "The request did not reach the server. Check your connection and try again.";
    }
  };
}

/* ───────────────────────────── Industries ───────────────────────────── */

function IndustryManager({ industries }: { industries: IndustryRow[] }) {
  const run = useAdminAction();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<IndustryRow | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const add = async () => {
    setAdding(true);
    setError(null);
    const err = await run(() => createIndustryAction(name), "Industry added.");
    setAdding(false);
    if (err) setError(err);
    else setName("");
  };

  return (
    <section>
      <SectionTitle title="Industries" description="Inactive industries, and every role inside them, are hidden from users choosing a target role." />
      <div className="rounded-lg border border-border bg-card shadow-soft">
        {industries.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No industries yet. Add the first one below, then add roles to it.</p>
        ) : (
          <ul className="divide-y divide-border">
            {industries.map((ind) => (
              <li key={ind.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{ind.name}</p>
                  <p className="tnum text-xs text-muted-foreground">
                    {ind.roleCount} {ind.roleCount === 1 ? "role" : "roles"}
                  </p>
                </div>
                <Badge tone={ind.isActive ? "success" : "neutral"}>{ind.isActive ? "Active" : "Inactive"}</Badge>
                <Switch
                  checked={ind.isActive}
                  disabled={toggling === ind.id}
                  label={`${ind.name} is ${ind.isActive ? "active" : "inactive"}`}
                  onCheckedChange={async (v) => {
                    setToggling(ind.id);
                    const err = await run(() => setIndustryActiveAction(ind.id, v), v ? "Industry activated." : "Industry deactivated.");
                    setToggling(null);
                    if (err) toast.error(err);
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setRenaming(ind);
                    setRenameValue(ind.name);
                    setRenameError(null);
                  }}
                >
                  <Pencil aria-hidden /> Rename
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex flex-wrap items-end gap-2 border-t border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Field label="New industry" htmlFor="new-industry" className="min-w-0 flex-1 basis-56" error={error ?? undefined}>
            <Input id="new-industry" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="For example: Healthcare" aria-invalid={error ? true : undefined} />
          </Field>
          <Button type="submit" loading={adding} disabled={name.trim().length < 2} className={cn(error && "mb-[22px]")}>
            {!adding && <Plus aria-hidden />} Add industry
          </Button>
        </form>
      </div>

      <Dialog open={renaming !== null} onOpenChange={(o) => !o && !renameBusy && setRenaming(null)}>
        <DialogContent title="Rename industry" description="The new name is shown to users immediately.">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renaming) return;
              setRenameBusy(true);
              setRenameError(null);
              const err = await run(() => renameIndustryAction(renaming.id, renameValue), "Industry renamed.");
              setRenameBusy(false);
              if (err) setRenameError(err);
              else setRenaming(null);
            }}
          >
            <Field label="Industry name" htmlFor="rename-industry" error={renameError ?? undefined}>
              <Input id="rename-industry" value={renameValue} maxLength={120} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRenaming(null)} disabled={renameBusy}>
                Cancel
              </Button>
              <Button type="submit" loading={renameBusy} disabled={renameValue.trim().length < 2}>
                Save name
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ───────────────────────────── Role dialog ───────────────────────────── */

function RoleDialog({ open, onClose, role, industries, defaultIndustryId }: { open: boolean; onClose: () => void; role: RoleRow | null; industries: IndustryRow[]; defaultIndustryId: string }) {
  const run = useAdminAction();
  const [title, setTitle] = useState(role?.title ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [industryId, setIndustryId] = useState(role?.industryId ?? defaultIndustryId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={role ? "Edit role" : "Add a job role"} description={role ? "Changes apply to the role library immediately." : "After adding the role, add its competency framework so assessments can be generated for it."}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const input = { title, description, industryId };
            const err = await run(() => (role ? updateRoleAction(role.id, input) : createRoleAction(input)), role ? "Role updated." : "Role added. Add its competencies next.");
            setBusy(false);
            if (err) setError(err);
            else onClose();
          }}
        >
          <Field label="Role title" htmlFor="role-title">
            <Input id="role-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Clinical Data Analyst" autoFocus />
          </Field>
          <Field label="Industry" htmlFor="role-industry">
            <Select id="role-industry" value={industryId} onChange={(e) => setIndustryId(e.target.value)}>
              {industries.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {i.isActive ? "" : " (inactive)"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description" htmlFor="role-description" optional hint="One or two sentences shown to users when they choose a target role.">
            <Textarea id="role-description" value={description} maxLength={1000} rows={4} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={title.trim().length < 2 || !industryId}>
              {role ? "Save role" : "Add role"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────────────────────── Requirement dialog ───────────────────────────── */

function RequirementDialog({ open, onClose, roleId, roleTitle, requirement }: { open: boolean; onClose: () => void; roleId: string; roleTitle: string; requirement: RequirementRow | null }) {
  const run = useAdminAction();
  const [name, setName] = useState(requirement?.name ?? "");
  const [kind, setKind] = useState<"skill" | "tool">(requirement?.kind === "tool" ? "tool" : "skill");
  const [importance, setImportance] = useState<"required" | "preferred">(requirement?.importance ?? "required");
  const [essential, setEssential] = useState(requirement?.essential ?? false);
  const [proficiency, setProficiency] = useState(String(requirement?.requiredProficiency ?? 70));
  const [why, setWhy] = useState(requirement?.whyItMatters ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const p = Number(proficiency);
  const proficiencyError = proficiency.trim() === "" || !Number.isInteger(p) || p < 0 || p > 100 ? "Enter a whole number from 0 to 100." : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={requirement ? "Edit competency" : "Add competency"} description={`Competency framework for ${roleTitle}.`}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (proficiencyError) return;
            setBusy(true);
            setError(null);
            const err = await run(
              () => saveRequirementAction(roleId, { id: requirement?.id, name, kind, importance, essential, requiredProficiency: p, whyItMatters: why }),
              requirement ? "Competency updated." : "Competency added.",
            );
            setBusy(false);
            if (err) setError(err);
            else onClose();
          }}
        >
          <Field label="Name" htmlFor="req-name" hint="Questions and scores are grouped under this name.">
            <Input id="req-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="For example: SQL querying" autoFocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Kind" htmlFor="req-kind">
              <Select id="req-kind" value={kind} onChange={(e) => setKind(e.target.value === "tool" ? "tool" : "skill")}>
                <option value="skill">Skill</option>
                <option value="tool">Tool</option>
              </Select>
            </Field>
            <Field label="Importance" htmlFor="req-importance">
              <Select id="req-importance" value={importance} onChange={(e) => setImportance(e.target.value === "preferred" ? "preferred" : "required")}>
                <option value="required">Required</option>
                <option value="preferred">Preferred</option>
              </Select>
            </Field>
            <Field label="Required proficiency" htmlFor="req-proficiency" error={proficiencyError} hint="0–100">
              <Input id="req-proficiency" type="number" inputMode="numeric" min={0} max={100} step={1} value={proficiency} onChange={(e) => setProficiency(e.target.value)} aria-invalid={proficiencyError ? true : undefined} />
            </Field>
          </div>
          <label className="flex items-start gap-2.5 text-sm font-medium">
            <Checkbox checked={essential} onChange={(e) => setEssential(e.target.checked)} className="mt-0.5" />
            <span>
              Essential skill
              <span className="block text-xs font-normal text-muted-foreground">A stage cannot be passed while an essential skill scores below the stage&apos;s minimum essential-skill score.</span>
            </span>
          </label>
          <Field label="Why it matters" htmlFor="req-why" optional hint="Shown to users in the skill gap analysis.">
            <Textarea id="req-why" value={why} maxLength={500} rows={3} onChange={(e) => setWhy(e.target.value)} />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={name.trim().length < 2 || Boolean(proficiencyError)}>
              {requirement ? "Save competency" : "Add competency"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────────────────────── Roles ───────────────────────────── */

function RoleCard({ role, industryName, industries }: { role: RoleRow; industryName: string; industries: IndustryRow[] }) {
  const run = useAdminAction();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [reqDialog, setReqDialog] = useState<{ requirement: RequirementRow | null; key: number } | null>(null);
  const [removing, setRemoving] = useState<RequirementRow | null>(null);
  const essentials = role.requirements.filter((r) => r.essential).length;

  return (
    <li className="rounded-lg border border-border bg-card shadow-soft">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={`role-${role.id}`} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{role.title}</span>
            <span className="tnum block text-xs text-muted-foreground">
              {industryName} · {role.requirements.length} {role.requirements.length === 1 ? "competency" : "competencies"} ({essentials} essential) · {role.targetCount} user {role.targetCount === 1 ? "target" : "targets"}
            </span>
          </span>
        </button>
        {role.requirements.length === 0 && <Badge tone="warning">No competencies</Badge>}
        <Badge tone={role.isActive ? "success" : "neutral"}>{role.isActive ? "Active" : "Inactive"}</Badge>
        <Switch
          checked={role.isActive}
          disabled={toggling}
          label={`${role.title} is ${role.isActive ? "active" : "inactive"}`}
          onCheckedChange={async (v) => {
            setToggling(true);
            const err = await run(() => setRoleActiveAction(role.id, v), v ? "Role activated." : "Role deactivated.");
            setToggling(false);
            if (err) toast.error(err);
          }}
        />
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          <Pencil aria-hidden /> Edit
        </Button>
        <Button size="icon" variant="ghost" aria-label={`Delete ${role.title}`} onClick={() => setDeleting(true)}>
          <Trash2 className="text-muted-foreground" aria-hidden />
        </Button>
      </div>

      {open && (
        <div id={`role-${role.id}`} className="border-t border-border p-4">
          {role.description && <p className="mb-4 max-w-3xl text-sm text-muted-foreground">{role.description}</p>}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">Competency framework</p>
            <Button size="sm" variant="outline" onClick={() => setReqDialog({ requirement: null, key: Date.now() })}>
              <Plus aria-hidden /> Add competency
            </Button>
          </div>
          {role.requirements.length === 0 ? (
            <Alert tone="warning">This role has no competencies, so no assessment can be generated for it. Add at least the required skills before activating it.</Alert>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-muted/50 text-[11px] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                    <th scope="col" className="px-3 py-2">Name</th>
                    <th scope="col" className="px-3 py-2">Kind</th>
                    <th scope="col" className="px-3 py-2">Importance</th>
                    <th scope="col" className="px-3 py-2 text-right">Proficiency</th>
                    <th scope="col" className="px-3 py-2">Why it matters</th>
                    <th scope="col" className="px-3 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {role.requirements.map((r) => (
                    <tr key={r.id} className="border-t border-border align-top">
                      <td className="px-3 py-2.5 font-medium">
                        {r.name}
                        {r.essential && (
                          <Badge tone="gold" className="ml-2">
                            Essential
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 capitalize">{r.kind}</td>
                      <td className="px-3 py-2.5 capitalize">{r.importance}</td>
                      <td className="tnum px-3 py-2.5 text-right">{r.requiredProficiency}%</td>
                      <td className="max-w-xs px-3 py-2.5 text-muted-foreground">{r.whyItMatters || "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => setReqDialog({ requirement: r, key: Date.now() })}>
                            <Pencil aria-hidden />
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Remove ${r.name}`} onClick={() => setRemoving(r)}>
                            <Trash2 className="text-muted-foreground" aria-hidden />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {editing && <RoleDialog open onClose={() => setEditing(false)} role={role} industries={industries} defaultIndustryId={role.industryId} />}
      {reqDialog && <RequirementDialog key={reqDialog.key} open onClose={() => setReqDialog(null)} roleId={role.id} roleTitle={role.title} requirement={reqDialog.requirement} />}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${role.title}?`}
        description={
          role.targetCount > 0
            ? `${role.targetCount} user ${role.targetCount === 1 ? "target depends" : "targets depend"} on this role, so it cannot be deleted. Deactivate it instead to hide it from new users.`
            : "The role and its competency framework will be permanently removed. This cannot be undone."
        }
        confirmLabel="Delete role"
        onConfirm={() => run(() => deleteRoleAction(role.id), "Role deleted.")}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name ?? "competency"}?`}
        description="New assessments for this role will no longer cover it. Scores already recorded for users are kept."
        confirmLabel="Remove competency"
        onConfirm={async () => (removing ? run(() => deleteRequirementAction(removing.id), "Competency removed.") : null)}
      />
    </li>
  );
}

export function RoleLibrary({ industries, roles }: { industries: IndustryRow[]; roles: RoleRow[] }) {
  const [filter, setFilter] = useState("all");
  const [adding, setAdding] = useState<number | null>(null);
  const industryName = (id: string) => industries.find((i) => i.id === id)?.name ?? "Unknown industry";
  const visible = filter === "all" ? roles : roles.filter((r) => r.industryId === filter);

  return (
    <div className="space-y-10">
      <IndustryManager industries={industries} />

      <section>
        <SectionTitle
          title="Job roles"
          description="Each role's competency framework drives CV matching, question generation and skill gap analysis. Changes are live for users as soon as they are saved."
          action={
            <Button onClick={() => setAdding(Date.now())} disabled={industries.length === 0}>
              <Plus aria-hidden /> Add role
            </Button>
          }
        />
        {industries.length > 0 && (
          <div className="mb-4 max-w-xs">
            <label htmlFor="role-filter" className="sr-only">
              Filter roles by industry
            </label>
            <Select id="role-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All industries ({roles.length})</option>
              {industries.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.roleCount})
                </option>
              ))}
            </Select>
          </div>
        )}
        {industries.length === 0 ? (
          <Alert>Add an industry first. Every role belongs to one industry.</Alert>
        ) : visible.length === 0 ? (
          <Alert>{filter === "all" ? "No roles yet. Use “Add role” to create the first one." : "No roles in this industry yet."}</Alert>
        ) : (
          <ul className="space-y-3">
            {visible.map((r) => (
              <RoleCard key={r.id} role={r} industryName={industryName(r.industryId)} industries={industries} />
            ))}
          </ul>
        )}
      </section>

      {adding !== null && <RoleDialog key={adding} open onClose={() => setAdding(null)} role={null} industries={industries} defaultIndustryId={filter !== "all" ? filter : (industries.find((i) => i.isActive)?.id ?? industries[0]?.id ?? "")} />}
    </div>
  );
}
