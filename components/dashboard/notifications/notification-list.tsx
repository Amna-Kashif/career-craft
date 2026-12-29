"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Award, Bell, BookOpen, Check, CheckCheck, ClipboardCheck, FileText, LockOpen, Map, Megaphone, MessageSquareWarning, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteNotificationAction, markNotificationsReadAction } from "@/lib/actions/account";
import type { NotificationType } from "@/lib/db/schema";
import { cn, formatDateTime, relativeTime } from "@/lib/utils";

export type NotificationView = { id: string; type: NotificationType; title: string; body: string; href: string | null; readAt: Date | null; createdAt: Date };

const ICONS: Record<NotificationType, LucideIcon> = {
  cv_analysis: FileText,
  assessment_generated: ClipboardCheck,
  assessment_results: ClipboardCheck,
  stage_unlocked: LockOpen,
  learning_reminder: BookOpen,
  roadmap_update: Map,
  achievement: Award,
  announcement: Megaphone,
  dispute: MessageSquareWarning,
};

export function NotificationList({ items }: { items: NotificationView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const unread = items.filter((n) => !n.readAt).length;

  const markAll = async () => {
    setBusy("all");
    const res = await markNotificationsReadAction();
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success("All notifications marked as read.");
    router.refresh();
  };
  const markOne = async (id: string, silent = false) => {
    if (!silent) setBusy(`read:${id}`);
    const res = await markNotificationsReadAction(id);
    if (!silent) setBusy(null);
    if (!res.ok) return void (silent || toast.error(res.error));
    router.refresh();
  };
  const remove = async (id: string) => {
    setBusy(`del:${id}`);
    const res = await deleteNotificationAction(id);
    setBusy(null);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Notification deleted.");
    router.refresh();
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="tnum text-sm text-muted-foreground" role="status" aria-live="polite">
          {unread === 0 ? "You are all caught up." : `${unread} unread`}
          {items.length >= 100 ? " · showing the latest 100" : ""}
        </p>
        <Button variant="outline" size="sm" loading={busy === "all"} disabled={unread === 0 || busy !== null} onClick={markAll}>
          {busy !== "all" && <CheckCheck aria-hidden />} Mark all as read
        </Button>
      </div>

      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-soft">
        {items.map((n) => {
          const Icon = ICONS[n.type] ?? Bell;
          const isUnread = !n.readAt;
          const text = (
            <>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={cn("text-sm group-hover:underline", isUnread ? "font-bold" : "font-semibold text-muted-foreground")}>{n.title}</span>
                {isUnread && <span className="text-[10px] font-bold tracking-[0.12em] text-gold uppercase">New</span>}
              </span>
              {n.body && <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>}
              <time dateTime={n.createdAt.toISOString()} title={formatDateTime(n.createdAt)} className="tnum mt-1 block text-xs text-muted-foreground">
                {relativeTime(n.createdAt)}
              </time>
            </>
          );
          return (
            <li key={n.id} className={cn("relative flex items-start gap-3 p-4 sm:gap-4 sm:px-5", isUnread && "bg-accent/40")}>
              {isUnread && <span className="absolute inset-y-0 left-0 w-0.5 bg-gold" aria-hidden />}
              <div className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-md border border-border", isUnread ? "bg-card text-primary" : "bg-muted text-muted-foreground")}>
                <Icon className="size-4" aria-hidden />
              </div>
              {n.href ? (
                <Link href={n.href} className="group min-w-0 flex-1 rounded-sm" onClick={() => isUnread && void markOne(n.id, true)}>
                  {text}
                </Link>
              ) : (
                <div className="min-w-0 flex-1">{text}</div>
              )}
              <div className="flex shrink-0 gap-1">
                {isUnread && (
                  <Button variant="ghost" size="icon" aria-label={`Mark “${n.title}” as read`} title="Mark as read" loading={busy === `read:${n.id}`} disabled={busy !== null} onClick={() => markOne(n.id)}>
                    {busy !== `read:${n.id}` && <Check aria-hidden />}
                  </Button>
                )}
                <Button variant="ghost" size="icon" aria-label={`Delete “${n.title}”`} title="Delete" className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive" loading={busy === `del:${n.id}`} disabled={busy !== null} onClick={() => remove(n.id)}>
                  {busy !== `del:${n.id}` && <Trash2 aria-hidden />}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
