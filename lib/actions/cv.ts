"use server";
import { revalidatePath } from "next/cache";
import { confirmCvVersion, deleteCv, deleteCvVersion, renameCv, requestCvAnalysis, retryCvParse, setActiveCv } from "@/lib/services/cv";
import { consumeLimit } from "@/lib/limits";
import { getSetting } from "@/lib/settings";
import { userAction } from "./run";

const refresh = () => revalidatePath("/dashboard", "layout");

export async function confirmCvAction(versionId: string, profile: unknown) {
  return userAction("cv.confirm", async (u) => {
    const r = await confirmCvVersion(u.id, String(versionId), profile);
    refresh();
    return r;
  });
}

export async function setActiveCvAction(cvId: string) {
  return userAction("cv.setActive", async (u) => {
    await setActiveCv(u.id, String(cvId));
    refresh();
  });
}

export async function renameCvAction(cvId: string, name: string) {
  return userAction("cv.rename", async (u) => {
    await renameCv(u.id, String(cvId), String(name));
    refresh();
  });
}

export async function deleteCvAction(cvId: string) {
  return userAction("cv.delete", async (u) => {
    await deleteCv(u.id, String(cvId));
    refresh();
  });
}

export async function deleteCvVersionAction(versionId: string) {
  return userAction("cv.deleteVersion", async (u) => {
    await deleteCvVersion(u.id, String(versionId));
    refresh();
  });
}

/** Re-runs the AI analysis for a confirmed version (e.g. after changing target role). */
export async function analyzeCvAction(versionId: string) {
  return userAction("cv.analyze", async (u) => {
    const limits = await getSetting("usageLimits");
    await consumeLimit(u.id, "cv_ai", limits.cvAnalysesPerDay, undefined, "You have reached today's limit for CV analyses. Please come back tomorrow.");
    const { jobId } = await requestCvAnalysis(u.id, String(versionId));
    return { jobId };
  });
}

export async function retryCvParseAction(versionId: string) {
  return userAction("cv.retryParse", async (u) => {
    const { jobId } = await retryCvParse(u.id, String(versionId));
    refresh();
    return { jobId };
  });
}
