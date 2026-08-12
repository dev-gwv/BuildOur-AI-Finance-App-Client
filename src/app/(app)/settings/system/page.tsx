import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/session";
import { getSettings, SETTINGS_ID } from "@/lib/settings";
import { SystemSettingsForm } from "@/components/SystemSettingsForm";
import { PageHeader } from "@/components/ui/PageHeader";

// Reflects live credentials, so it must never be cached.
export const dynamic = "force-dynamic";

export default async function SystemSettingsPage() {
  const user = await requireSessionUser();
  if (user.role !== "ADMIN") redirect("/dashboard");

  const [row, resolved] = await Promise.all([
    prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } }),
    getSettings(),
  ]);

  // Secrets never leave the server — only whether one is stored.
  const settings = {
    smtpHost: row?.smtpHost ?? "",
    smtpPort: row?.smtpPort ?? 465,
    smtpUser: row?.smtpUser ?? "",
    smtpFrom: row?.smtpFrom ?? "",
    hasSmtpPassword: Boolean(row?.smtpPassword),
    supabaseUrl: row?.supabaseUrl ?? "",
    storageBucket: row?.storageBucket ?? "",
    hasSupabaseServiceKey: Boolean(row?.supabaseServiceKey),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System settings"
        description="Your own storage and email credentials. Saved here, they take effect immediately — no redeploy."
      />
      <SystemSettingsForm
        settings={settings}
        status={{ mail: resolved.mailSource, storage: resolved.storageSource }}
        databaseOk
      />
    </div>
  );
}
