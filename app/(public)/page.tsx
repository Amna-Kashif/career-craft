import {
  Assessments,
  CareerPaths,
  CvAnalysis,
  Faq,
  Features,
  FinalCta,
  Hero,
  HowItWorks,
  ReadinessReports,
  Roadmaps,
  SkillEvaluation,
  SkillGaps,
} from "@/components/landing/sections";
import { getSessionUser } from "@/lib/auth/session";

export default async function LandingPage() {
  const signedIn = Boolean(await getSessionUser().catch(() => null));
  return (
    <>
      <Hero signedIn={signedIn} />
      <HowItWorks />
      <CvAnalysis />
      <Assessments />
      <SkillEvaluation />
      <ReadinessReports />
      <SkillGaps />
      <Roadmaps />
      <CareerPaths signedIn={signedIn} />
      <Features />
      <Faq />
      <FinalCta signedIn={signedIn} />
    </>
  );
}
