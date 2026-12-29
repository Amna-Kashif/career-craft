"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ban, MoreHorizontal, ShieldCheck, ShieldOff, Trash2, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/interview/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/overlay";
import { deleteUserAction, setUserDisabledAction, setUserRoleAction } from "@/lib/actions/admin";

type Pending = "promote" | "demote" | "disable" | "enable" | "delete";

const COPY: Record<Pending, { title: string; description: (email: string) => string; confirm: string; destructive: boolean; done: string }> = {
  promote: {
    title: "Make this user an administrator?",
    description: (e) => `${e} will be able to manage users, the role library, scoring, disputes and every other admin setting.`,
    confirm: "Make administrator",
    destructive: false,
    done: "User promoted to administrator.",
  },
  demote: { title: "Remove administrator role?", description: (e) => `${e} will lose access to the admin area and keep a normal user account.`, confirm: "Remove admin role", destructive: true, done: "Administrator role removed." },
  disable: { title: "Disable this account?", description: (e) => `${e} will be signed out everywhere and will not be able to sign in until the account is enabled again. No data is deleted.`, confirm: "Disable account", destructive: true, done: "Account disabled and signed out." },
  enable: { title: "Enable this account?", description: (e) => `${e} will be able to sign in again.`, confirm: "Enable account", destructive: false, done: "Account enabled." },
  delete: {
    title: "Permanently delete this user?",
    description: (e) => `This deletes ${e} together with their CV files, profile, assessments, results and conversations. It cannot be undone.`,
    confirm: "Delete user permanently",
    destructive: true,
    done: "User deleted.",
  },
};

export function UserActions({ user, isSelf }: { user: { id: string; email: string; role: string; disabled: boolean }; isSelf: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const isAdmin = user.role === "admin";

  const run = async (): Promise<string | null> => {
    if (!pending) return null;
    const res =
      pending === "promote"
        ? await setUserRoleAction(user.id, "admin")
        : pending === "demote"
          ? await setUserRoleAction(user.id, "user")
          : pending === "disable"
            ? await setUserDisabledAction(user.id, true)
            : pending === "enable"
              ? await setUserDisabledAction(user.id, false)
              : await deleteUserAction(user.id);
    if (!res.ok) return res.error;
    toast.success(COPY[pending].done);
    router.refresh();
    return null;
  };

  if (isSelf) return <span className="text-xs text-muted-foreground">Your account</span>;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${user.email}`} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
          <MoreHorizontal className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {isAdmin ? (
            <DropdownMenuItem onSelect={() => setPending("demote")}>
              <ShieldOff /> Remove admin role
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => setPending("promote")}>
              <ShieldCheck /> Make administrator
            </DropdownMenuItem>
          )}
          {user.disabled ? (
            <DropdownMenuItem onSelect={() => setPending("enable")}>
              <UserCheck /> Enable account
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => setPending("disable")}>
              <Ban /> Disable account
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setPending("delete")}>
            <Trash2 /> Delete user
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {pending && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={COPY[pending].title}
          description={COPY[pending].description(user.email)}
          confirmLabel={COPY[pending].confirm}
          destructive={COPY[pending].destructive}
          onConfirm={run}
        />
      )}
    </>
  );
}
