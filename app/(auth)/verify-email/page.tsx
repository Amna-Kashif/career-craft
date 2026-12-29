import type { Metadata } from "next";
import { VerifyEmailPanel } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Verify your email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string | string[] }> }) {
  const { email } = await searchParams;
  const value = typeof email === "string" && email.length <= 254 ? email : undefined;
  return <VerifyEmailPanel email={value} />;
}
