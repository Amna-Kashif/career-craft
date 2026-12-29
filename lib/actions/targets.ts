"use server";
import { revalidatePath } from "next/cache";
import { createTargetFromJobDescription, createTargetFromRole, deleteTarget, requestTargetMatch, setActiveTarget } from "@/lib/services/targets";
import { consumeLimit } from "@/lib/limits";
import { getSetting } from "@/lib/settings";
import { userAction } from "./run";

const refresh = () => revalidatePath("/dashboard", "layout");

/** Returns jobId when a CV↔role match was started (null if there is no confirmed profile yet). */
export async function addRoleTargetAction(jobRoleId: string) {
  return userAction("target.addRole", async (u) => {
    const r = await createTargetFromRole(u.id, String(jobRoleId));
    refresh();
    return r;
  });
}

export async function addJobDescriptionTargetAction(text: string) {
  return userAction("target.addJd", async (u) => {
    const limits = await getSetting("usageLimits");
    await consumeLimit(u.id, "cv_ai", limits.cvAnalysesPerDay, undefined, "You have reached today's limit for job description analyses. Please come back tomorrow.");
    const r = await createTargetFromJobDescription(u.id, String(text));
    refresh();
    return r;
  });
}

export async function setActiveTargetAction(targetId: string) {
  return userAction("target.setActive", async (u) => {
    const job = await setActiveTarget(u.id, String(targetId));
    refresh();
    return { jobId: job?.jobId ?? null };
  });
}

export async function deleteTargetAction(targetId: string) {
  return userAction("target.delete", async (u) => {
    await deleteTarget(u.id, String(targetId));
    refresh();
  });
}

export async function rematchTargetAction(targetId: string) {
  return userAction("target.rematch", async (u) => {
    const { jobId } = await requestTargetMatch(u.id, String(targetId));
    return { jobId };
  });
}
