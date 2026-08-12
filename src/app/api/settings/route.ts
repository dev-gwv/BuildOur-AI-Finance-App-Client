import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { encryptSecret } from "@/lib/secrets";
import { getSettings, SETTINGS_ID, type MailConfig } from "@/lib/settings";
import { sendTestMail } from "@/lib/mailer";
import { ensureBucket } from "@/lib/storage";

/**
 * Deployment-wide credentials.
 *
 * Secrets are write-only: a saved password or service key is never returned,
 * only whether one is present. Reading them back would put them in a browser,
 * in the network log, and in anyone's shoulder view for no benefit.
 */
export const GET = withApiErrors(async () => {
  await requireAdmin();

  const [row, resolved] = await Promise.all([
    prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } }),
    getSettings(),
  ]);

  return NextResponse.json({
    settings: {
      smtpHost: row?.smtpHost ?? "",
      smtpPort: row?.smtpPort ?? 465,
      smtpUser: row?.smtpUser ?? "",
      smtpFrom: row?.smtpFrom ?? "",
      hasSmtpPassword: Boolean(row?.smtpPassword),

      supabaseUrl: row?.supabaseUrl ?? "",
      storageBucket: row?.storageBucket ?? "",
      hasSupabaseServiceKey: Boolean(row?.supabaseServiceKey),
    },
    status: {
      mail: resolved.mailSource,
      storage: resolved.storageSource,
    },
  });
});

/** Reads a field, treating an absent key as "leave alone" and "" as "clear". */
function optional(body: Record<string, unknown>, key: string): string | null | undefined {
  if (!(key in body)) return undefined;
  const value = String(body[key] ?? "").trim();
  return value || null;
}

export const PATCH = withApiErrors(async (req: NextRequest) => {
  await requireAdmin();
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) throw new ApiError(400, "Expected a JSON body");

  const data: Record<string, unknown> = {};

  for (const key of ["smtpHost", "smtpUser", "smtpFrom", "supabaseUrl", "storageBucket"]) {
    const value = optional(body, key);
    if (value !== undefined) data[key] = value;
  }

  if ("smtpPort" in body) {
    const port = Number(body.smtpPort ?? 465);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ApiError(400, "SMTP port must be a number between 1 and 65535");
    }
    data.smtpPort = port;
  }

  if (typeof data.supabaseUrl === "string" && !/^https:\/\/[^\s]+$/.test(data.supabaseUrl)) {
    throw new ApiError(400, "The Supabase URL should look like https://xxxxxxxx.supabase.co");
  }

  // A blank secret means "keep what's stored"; an explicit clear flag removes
  // it. Without that distinction, saving the form would wipe the password every
  // time, since the field is never populated on load.
  const smtpPassword = String(body.smtpPassword ?? "");
  if (smtpPassword) data.smtpPassword = encryptSecret(smtpPassword);
  else if (body.clearSmtpPassword === true) data.smtpPassword = null;

  const serviceKey = String(body.supabaseServiceKey ?? "");
  if (serviceKey) data.supabaseServiceKey = encryptSecret(serviceKey);
  else if (body.clearSupabaseServiceKey === true) data.supabaseServiceKey = null;

  await prisma.appSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...data },
    update: data,
  });

  // Credentials that don't reach a working bucket are worse than none, because
  // the failure only shows up when someone attaches a file. Check now.
  let storageWarning: string | null = null;
  if (data.supabaseUrl !== undefined || data.supabaseServiceKey !== undefined) {
    try {
      await ensureBucket();
    } catch (err) {
      storageWarning = err instanceof Error ? err.message : "Could not reach storage";
    }
  }

  return NextResponse.json({ ok: true, storageWarning });
});

/**
 * Sends a real email with the credentials as typed, so they can be proved
 * before being saved — a wrong SMTP host otherwise surfaces as a failed
 * invoice weeks later.
 */
export const POST = withApiErrors(async (req: NextRequest) => {
  await requireAdmin();
  const body = await req.json().catch(() => null);

  const to = String(body?.to ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) {
    throw new ApiError(400, "Enter a valid address to send the test to");
  }

  // Use what was typed if a password came with it, otherwise whatever is
  // already in effect — so "test" works without retyping the password.
  let config: MailConfig | null;
  const typedPassword = String(body?.smtpPassword ?? "");

  if (typedPassword && body?.smtpHost && body?.smtpUser) {
    const port = Number(body.smtpPort ?? 465);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ApiError(400, "SMTP port must be a number between 1 and 65535");
    }
    config = {
      host: String(body.smtpHost).trim(),
      port,
      user: String(body.smtpUser).trim(),
      password: typedPassword,
      from: String(body.smtpFrom ?? "").trim() || String(body.smtpUser).trim(),
    };
  } else {
    config = (await getSettings()).mail;
  }

  if (!config) throw new ApiError(400, "Fill in the SMTP details first");

  try {
    await sendTestMail(config, to);
  } catch (err) {
    // The provider's message is the useful part here ("535 Authentication
    // Failed" tells the admin exactly what to fix), so pass it through.
    throw new ApiError(400, err instanceof Error ? err.message : "The test email failed to send");
  }

  return NextResponse.json({ ok: true });
});
