import "server-only";
import { z } from "zod";

/**
 * The only two variables that *must* be environment variables.
 *
 * Everything else a customer needs to supply — storage credentials, SMTP — is
 * editable from Settings → System and stored in the database. These two can't
 * be: the app needs DATABASE_URL to read that table at all, and AUTH_SECRET to
 * verify the session of whoever is asking to change it.
 *
 * Validation is lazy rather than at import time: `next build` runs without a
 * database, and a build that dies on a missing variable is far more confusing
 * than a running app that says exactly what's absent.
 */
const schema = z.object({
  DATABASE_URL: z
    .string()
    .min(1)
    .describe("Supabase → Project Settings → Database → Connection string (Transaction pooler)"),

  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET must be at least 32 characters — generate one with: openssl rand -base64 32"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validated environment. Throws a readable list of problems on first use. */
export function env(): Env {
  if (cached) return cached;

  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(
      `Configuration is incomplete. Fix these environment variables and redeploy:\n${problems}\n\n` +
        `See .env.example for where each value comes from.`
    );
  }

  cached = parsed.data;
  return cached;
}

/**
 * Non-throwing view of the same check, so the setup screen and the root
 * redirect can report what's missing instead of returning a 500.
 */
export function envStatus(): { ok: boolean; missing: string[] } {
  const parsed = schema.safeParse(process.env);
  return {
    ok: parsed.success,
    missing: parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => String(i.path[0])))],
  };
}
