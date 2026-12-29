import Link from "next/link";
import { Target } from "lucide-react";
import { EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/** Shown by every assessment/readiness page when the user has not chosen an active target role. */
export function NoTargetState({ purpose }: { purpose: string }) {
  return (
    <EmptyState
      icon={Target}
      title="Choose a target role first"
      description={`${purpose} Pick a role from the library or paste a job description, then come back here.`}
      action={
        <Button asChild>
          <Link href="/dashboard/targets">Open Target Roles</Link>
        </Button>
      }
    />
  );
}
