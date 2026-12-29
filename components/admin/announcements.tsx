"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Megaphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/interview/confirm-dialog";
import { Alert, Badge, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/form";
import { createAnnouncementAction, deleteAnnouncementAction, setAnnouncementActiveAction } from "@/lib/actions/admin";
import { formatDate } from "@/lib/utils";
import { SectionTitle } from "./table";

export type AnnouncementRow = { id: string; title: string; body: string; isActive: boolean; createdAt: string };

export function AnnouncementManager({ rows }: { rows: AnnouncementRow[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AnnouncementRow | null>(null);
  const canCreate = title.trim().length >= 3 && body.trim().length >= 3;

  const create = async () => {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createAnnouncementAction({ title, body });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setTitle("");
      setBody("");
      toast.success("Announcement published to users' dashboards.");
      router.refresh();
    } catch {
      setError("The request did not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section>
        <SectionTitle title="New announcement" description="Published immediately as active." />
        <form
          noValidate
          className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-soft"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <Field label="Title" htmlFor="announcement-title">
            <Input id="announcement-title" value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Scheduled maintenance on Saturday" />
          </Field>
          <Field label="Message" htmlFor="announcement-body" hint={`${body.length} / 1,200 characters. Shown as plain text.`}>
            <Textarea id="announcement-body" value={body} maxLength={1200} rows={5} onChange={(e) => setBody(e.target.value)} />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex justify-end">
            <Button type="submit" loading={busy} disabled={!canCreate}>
              Publish announcement
            </Button>
          </div>
        </form>
      </section>

      <section>
        <SectionTitle title="Announcements" description="Active announcements appear on every user's dashboard." />
        {rows.length === 0 ? (
          <EmptyState icon={Megaphone} title="No announcements" description="Publish an announcement to show a notice on users' dashboards, for example about maintenance or a new role library." />
        ) : (
          <ul className="space-y-3">
            {rows.map((a) => (
              <li key={a.id} className="rounded-lg border border-border bg-card p-4 shadow-soft sm:p-5">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge tone={a.isActive ? "success" : "neutral"}>{a.isActive ? "Active" : "Inactive"}</Badge>
                      <span className="text-xs text-muted-foreground">Created {formatDate(a.createdAt)}</span>
                    </div>
                    <h3 className="font-semibold break-words">{a.title}</h3>
                    <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted-foreground">{a.body}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={a.isActive}
                      disabled={toggling === a.id}
                      label={`${a.title} is ${a.isActive ? "active" : "inactive"}`}
                      onCheckedChange={async (v) => {
                        setToggling(a.id);
                        try {
                          const res = await setAnnouncementActiveAction(a.id, v);
                          if (!res.ok) toast.error(res.error);
                          else {
                            toast.success(v ? "Announcement activated." : "Announcement deactivated.");
                            router.refresh();
                          }
                        } catch {
                          toast.error("The request did not reach the server. Please try again.");
                        } finally {
                          setToggling(null);
                        }
                      }}
                    />
                    <Button size="icon" variant="ghost" aria-label={`Delete announcement: ${a.title}`} onClick={() => setDeleting(a)}>
                      <Trash2 className="text-muted-foreground" aria-hidden />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this announcement?"
        description="It will be removed from users' dashboards and cannot be restored. Deactivate it instead if you may need it again."
        confirmLabel="Delete announcement"
        onConfirm={async () => {
          if (!deleting) return null;
          const res = await deleteAnnouncementAction(deleting.id);
          if (!res.ok) return res.error;
          toast.success("Announcement deleted.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}
