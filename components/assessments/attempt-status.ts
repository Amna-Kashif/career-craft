import type { AttemptStatus } from "@/lib/db/schema";

export type AttemptStatusData = {
  status: AttemptStatus;
  error: string | null;
  serverNow: string;
  deadlineAt: string | null;
  job: { status: "queued" | "running" | "succeeded" | "failed"; stage: string; progress: number; error: string | null } | null;
};

/** Reads the authoritative attempt state (status, server clock, deadline, live job progress). */
export async function fetchAttemptStatus(attemptId: string, signal?: AbortSignal): Promise<AttemptStatusData> {
  const res = await fetch(`/api/attempts/${attemptId}/status`, { cache: "no-store", signal });
  const json = (await res.json()) as { ok: true; data: AttemptStatusData } | { ok: false; error: string };
  if (!json.ok) throw new StatusError(json.error, res.status);
  return json.data;
}

export class StatusError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
