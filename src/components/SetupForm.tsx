"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

const fieldClass =
  "mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-neutral-700 dark:bg-neutral-950";
const labelClass = "block text-sm font-medium text-neutral-700 dark:text-neutral-300";

export function SetupForm({ tokenRequired }: { tokenRequired: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gstRegistered, setGstRegistered] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const payload = {
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      companyName: form.get("companyName"),
      gstin: form.get("gstin"),
      gstRegistered,
      setupToken: form.get("setupToken"),
    };

    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Setup failed");
        return;
      }
      // Straight to sign-in — the account exists but there's no session yet.
      router.push("/login");
    } catch {
      setError("Network error — please try again");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 space-y-5 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div>
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
          Your administrator account
        </h2>
        <div className="mt-3 space-y-3">
          <div>
            <label className={labelClass}>Your name</label>
            <input name="name" required className={fieldClass} />
          </div>
          <div>
            <label className={labelClass}>Email</label>
            <input name="email" type="email" required autoComplete="username" className={fieldClass} />
          </div>
          <div>
            <label className={labelClass}>Password</label>
            <input
              name="password"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              className={fieldClass}
            />
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              At least {MIN_PASSWORD_LENGTH} characters. This is the only account that can create
              others, so use your password manager.
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-neutral-100 pt-5 dark:border-neutral-800">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
          Your first business
        </h2>
        <div className="mt-3 space-y-3">
          <div>
            <label className={labelClass}>Business name</label>
            <input name="companyName" required className={fieldClass} />
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Address, logo, bank details and invoice numbering are all set afterwards in Invoice
              Settings. You can add more businesses later.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={gstRegistered}
              onChange={(e) => setGstRegistered(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300"
            />
            This business is GST registered
          </label>
          {gstRegistered && (
            <div>
              <label className={labelClass}>GSTIN</label>
              <input name="gstin" placeholder="07AAAAA0000A1Z5" className={fieldClass} />
            </div>
          )}
        </div>
      </div>

      {tokenRequired && (
        <div className="border-t border-neutral-100 pt-5 dark:border-neutral-800">
          <label className={labelClass}>Setup token</label>
          <input name="setupToken" required className={fieldClass} />
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            The value you set as SETUP_TOKEN in the environment.
          </p>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <Button type="submit" loading={pending} className="w-full">
        Create account and finish setup
      </Button>
    </form>
  );
}
