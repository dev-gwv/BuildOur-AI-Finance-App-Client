"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Database, HardDrive, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";

const fieldClass =
  "mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-neutral-700 dark:bg-neutral-950";
const labelClass = "block text-sm font-medium text-neutral-700 dark:text-neutral-300";
const hintClass = "mt-1 text-xs text-neutral-500 dark:text-neutral-400";

export type Source = "settings" | "environment" | "unset";

export interface SystemSettings {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpFrom: string;
  hasSmtpPassword: boolean;
  supabaseUrl: string;
  storageBucket: string;
  hasSupabaseServiceKey: boolean;
}

export function SystemSettingsForm({
  settings,
  status,
  databaseOk,
}: {
  settings: SystemSettings;
  status: { mail: Source; storage: Source };
  databaseOk: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [savingMail, setSavingMail] = useState(false);
  const [savingStorage, setSavingStorage] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState("");

  const [smtpPassword, setSmtpPassword] = useState("");
  const [serviceKey, setServiceKey] = useState("");

  async function save(payload: Record<string, unknown>, onDone: () => void) {
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Couldn't save these settings");
        return;
      }
      if (data.storageWarning) toast.error(`Saved, but storage isn't reachable: ${data.storageWarning}`);
      else toast.success("Saved");
      router.refresh();
    } catch {
      toast.error("Network error — please try again");
    } finally {
      onDone();
    }
  }

  async function saveMail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingMail(true);
    const form = new FormData(e.currentTarget);
    await save(
      {
        smtpHost: form.get("smtpHost"),
        smtpPort: form.get("smtpPort"),
        smtpUser: form.get("smtpUser"),
        smtpFrom: form.get("smtpFrom"),
        smtpPassword,
      },
      () => {
        setSavingMail(false);
        setSmtpPassword("");
      }
    );
  }

  async function saveStorage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingStorage(true);
    const form = new FormData(e.currentTarget);
    await save(
      {
        supabaseUrl: form.get("supabaseUrl"),
        storageBucket: form.get("storageBucket"),
        supabaseServiceKey: serviceKey,
      },
      () => {
        setSavingStorage(false);
        setServiceKey("");
      }
    );
  }

  async function sendTest() {
    if (!testTo.trim()) {
      toast.error("Enter an address to send the test to");
      return;
    }
    setTesting(true);
    try {
      const form = document.getElementById("smtp-form") as HTMLFormElement | null;
      const values = form ? new FormData(form) : null;
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: testTo,
          smtpHost: values?.get("smtpHost"),
          smtpPort: values?.get("smtpPort"),
          smtpUser: values?.get("smtpUser"),
          smtpFrom: values?.get("smtpFrom"),
          smtpPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(data.error ?? "The test email failed");
      else toast.success(`Test email sent to ${testTo}`);
    } catch {
      toast.error("Network error — please try again");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            File storage
          </h2>
          <StatusPill source={status.storage} />
        </CardHeader>
        <CardBody>
          <p className={`${hintClass} mt-0 mb-4`}>
            Where expense screenshots, delivery orders and payment proofs are kept. The bucket is
            private — files are only readable through this app, after a permission check.
          </p>
          <form onSubmit={saveStorage} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Supabase project URL</label>
                <input
                  name="supabaseUrl"
                  defaultValue={settings.supabaseUrl}
                  placeholder="https://xxxxxxxx.supabase.co"
                  className={fieldClass}
                />
                <p className={hintClass}>Project Settings → Data API → Project URL</p>
              </div>
              <div>
                <label className={labelClass}>Bucket name</label>
                <input
                  name="storageBucket"
                  defaultValue={settings.storageBucket}
                  placeholder="finance-uploads"
                  className={fieldClass}
                />
                <p className={hintClass}>Created automatically if it doesn&apos;t exist.</p>
              </div>
            </div>
            <div>
              <label className={labelClass}>Service role key</label>
              <input
                type="password"
                value={serviceKey}
                onChange={(e) => setServiceKey(e.target.value)}
                placeholder={
                  settings.hasSupabaseServiceKey ? "Saved — type a new key to replace it" : "eyJhbGci…"
                }
                autoComplete="new-password"
                className={fieldClass}
              />
              <p className={hintClass}>
                Project Settings → API keys → <code>service_role</code>. Stored encrypted and never
                shown again. Leave blank to keep the current one.
              </p>
            </div>
            <div>
              <Button type="submit" loading={savingStorage}>
                Save storage settings
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            Outgoing email
          </h2>
          <StatusPill source={status.mail} />
        </CardHeader>
        <CardBody>
          <p className={`${hintClass} mt-0 mb-4`}>
            Used to email invoices to customers. Use your own mailbox so they arrive from an address
            customers recognise. Everything else in the app works without this.
          </p>
          <form id="smtp-form" onSubmit={saveMail} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>SMTP host</label>
                <input
                  name="smtpHost"
                  defaultValue={settings.smtpHost}
                  placeholder="smtp.zoho.com"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Port</label>
                <input
                  name="smtpPort"
                  type="number"
                  min="1"
                  max="65535"
                  defaultValue={settings.smtpPort}
                  className={fieldClass}
                />
                <p className={hintClass}>465 for TLS, 587 for STARTTLS.</p>
              </div>
              <div>
                <label className={labelClass}>Username</label>
                <input
                  name="smtpUser"
                  defaultValue={settings.smtpUser}
                  placeholder="billing@yourcompany.com"
                  autoComplete="off"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>From address</label>
                <input
                  name="smtpFrom"
                  defaultValue={settings.smtpFrom}
                  placeholder="Same as username"
                  className={fieldClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Password</label>
              <input
                type="password"
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                placeholder={
                  settings.hasSmtpPassword ? "Saved — type a new password to replace it" : ""
                }
                autoComplete="new-password"
                className={fieldClass}
              />
              <p className={hintClass}>
                For Google Workspace or Zoho with 2FA, this is an app password, not your login
                password. Stored encrypted. Leave blank to keep the current one.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-2 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900/60">
              <div className="min-w-[220px] flex-1">
                <label className={labelClass}>Send a test to</label>
                <input
                  type="email"
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder="you@yourcompany.com"
                  className={fieldClass}
                />
              </div>
              <Button type="button" variant="secondary" loading={testing} onClick={sendTest}>
                Send test email
              </Button>
            </div>

            <div>
              <Button type="submit" loading={savingMail}>
                Save email settings
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex items-center gap-2">
          <Database className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            Database and sessions
          </h2>
        </CardHeader>
        <CardBody className="space-y-3 text-sm">
          <p className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {databaseOk ? "Connected." : "Reachable."}
          </p>
          <div className="flex gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/60">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              <code>DATABASE_URL</code> and <code>AUTH_SECRET</code>{" "}
              can only be set as environment variables, not here. The app needs the first to read
              this page at all, and the second
              to check that you are an admin before showing it to you. Change them in your hosting
              provider&apos;s environment settings and redeploy. Changing{" "}
              <code>AUTH_SECRET</code> signs everyone out, and makes the credentials saved above
              unreadable — you would need to enter them again.
            </p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function StatusPill({ source }: { source: Source }) {
  const label =
    source === "settings"
      ? "Configured here"
      : source === "environment"
        ? "From environment"
        : "Not set up";
  const tone =
    source === "unset"
      ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400";

  return <span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}
