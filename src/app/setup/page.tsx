import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { envStatus } from "@/lib/env";
import { setupNeeded, setupTokenRequired } from "@/lib/setup";
import { SetupForm } from "@/components/SetupForm";
import { APP_NAME } from "@/lib/appName";

// Reflects the live state of the database, so it must never be prerendered.
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const status = envStatus();

  // Once an account exists this page has no reason to be reachable.
  if (status.ok && !(await setupNeeded())) redirect("/login");

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-12">
      <h1 className="text-2xl font-semibold text-neutral-900 dark:text-neutral-100">
        Set up {APP_NAME}
      </h1>
      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
        This runs once, on an empty database. It creates your administrator account and your first
        business, then locks itself.
      </p>

      <div className="mt-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
          Connection check
        </h2>
        {status.ok ? (
          <p className="mt-2 flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            Database and session secret are present.
          </p>
        ) : (
          <div className="mt-2 space-y-2 text-sm">
            <p className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
              Add these environment variables, then redeploy and reload this page:
            </p>
            <ul className="ml-6 list-disc font-mono text-xs text-neutral-600 dark:text-neutral-400">
              {status.missing.map((key) => (
                <li key={key}>{key}</li>
              ))}
            </ul>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Every value and where it comes from is listed in <code>.env.example</code>.
            </p>
          </div>
        )}
        {status.ok && (
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            File storage and outgoing email are set up afterwards, from inside the app under
            Settings → System. Nothing else is needed to get started.
          </p>
        )}
      </div>

      {status.ok && <SetupForm tokenRequired={setupTokenRequired()} />}
    </main>
  );
}
