import type { Metadata } from "next";
import { SettingsTabs } from "@/components/dashboard/settings/settings-tabs";
import { PageHeader } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { defaultNotificationPrefs } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getCareerProfile } from "@/lib/services/dashboard";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ tab }, profile] = await Promise.all([searchParams, getCareerProfile(user.id)]);

  return (
    <>
      <PageHeader eyebrow="Settings" title="Settings" description="Your account, security, notifications and data." />
      <SettingsTabs
        user={{ name: user.name, email: user.email, emailVerified: user.emailVerified }}
        prefs={{ ...defaultNotificationPrefs, ...profile.notificationPrefs }}
        emailConfigured={Boolean(env.email.resendKey)}
        initialTab={tab}
      />
    </>
  );
}
