/** Stage unlocking rules. Pure: the server calls these with database state; the client never decides. */

export type StageState = { position: number; title: string; passed: boolean };
export type StageStatus = "locked" | "available" | "passed";

/** A stage is available when it is first or the stage immediately before it has been passed. */
export function computeStageStatuses(stages: StageState[]): { position: number; status: StageStatus; lockedReason: string | null }[] {
  const ordered = [...stages].sort((a, b) => a.position - b.position);
  return ordered.map((s, i) => {
    if (s.passed) return { position: s.position, status: "passed", lockedReason: null };
    const prev = ordered[i - 1];
    if (!prev || prev.passed) return { position: s.position, status: "available", lockedReason: null };
    const blocker = ordered.slice(0, i).find((p) => !p.passed)!;
    return {
      position: s.position,
      status: "locked",
      lockedReason: `Pass “${blocker.title}” (stage ${blocker.position}) to unlock this stage.`,
    };
  });
}

export function canStartStage(stages: StageState[], position: number): { allowed: boolean; reason: string | null } {
  const st = computeStageStatuses(stages).find((s) => s.position === position);
  if (!st) return { allowed: false, reason: "This stage does not exist." };
  if (st.status === "locked") return { allowed: false, reason: st.lockedReason };
  return { allowed: true, reason: null };
}

export function hasPassed(score: number, passingScore: number, essentialFailures: string[]): boolean {
  return score >= passingScore && essentialFailures.length === 0;
}
