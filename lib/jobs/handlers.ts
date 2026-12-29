import "server-only";
import type { JobType } from "@/lib/db/schema";
import type { JobHandler } from "./index";
import { runCvAnalysis, runCvParse } from "@/lib/services/cv";
import { runTargetMatch } from "@/lib/services/targets";
import { runAttemptGeneration, runAttemptGrading } from "@/lib/services/assessments";
import { runRoadmapGeneration } from "@/lib/services/roadmap";

export const handlers: Record<JobType, JobHandler> = {
  "cv.parse": (p, ctx) => runCvParse(ctx.userId, p.cvVersionId, ctx.progress),
  "cv.analyze": (p, ctx) => runCvAnalysis(ctx.userId, p.cvVersionId, ctx.progress),
  "target.match": (p, ctx) => runTargetMatch(ctx.userId, p.targetId, ctx.progress),
  "attempt.generate": (p, ctx) => runAttemptGeneration(ctx.userId, p.attemptId, ctx.progress),
  "attempt.grade": (p, ctx) => runAttemptGrading(ctx.userId, p.attemptId, ctx.progress),
  "roadmap.generate": (p, ctx) => runRoadmapGeneration(ctx.userId, p.targetId, Number(p.hoursPerWeek), ctx.progress),
};
