import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-auth";
import { decryptSecret } from "@/lib/secrets";

export const SETTINGS_ID = "default";

export interface MailConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

export interface StorageConfig {
  url: string;
  serviceKey: string;
  bucket: string;
}

/** Where a value came from, so the settings screen can say so. */
export type Source = "settings" | "environment" | "unset";

export interface ResolvedSettings {
  mail: MailConfig | null;
  mailSource: Source;
  storage: StorageConfig | null;
  storageSource: Source;
}

/**
 * Saved settings win over environment variables, which stay as the fallback so
 * a deployment configured the old way keeps working untouched.
 *
 * Cached per request: several call sites ask for this while rendering one page,
 * and there is no reason to read the row more than once.
 */
export const getSettings = cache(async (): Promise<ResolvedSettings> => {
  const row = await prisma.appSettings.findUnique({ where: { id: SETTINGS_ID } });

  const smtpPassword = decryptSecret(row?.smtpPassword ?? null);
  const savedMail =
    row?.smtpHost && row.smtpUser && smtpPassword
      ? {
          host: row.smtpHost,
          port: row.smtpPort ?? 465,
          user: row.smtpUser,
          password: smtpPassword,
          from: row.smtpFrom || row.smtpUser,
        }
      : null;

  const envMail =
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
      ? {
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT ?? 465),
          user: process.env.SMTP_USER,
          password: process.env.SMTP_PASS,
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
        }
      : null;

  const serviceKey = decryptSecret(row?.supabaseServiceKey ?? null);
  const savedStorage =
    row?.supabaseUrl && serviceKey
      ? {
          url: row.supabaseUrl,
          serviceKey,
          bucket: row.storageBucket || "finance-uploads",
        }
      : null;

  const envStorage =
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? {
          url: process.env.SUPABASE_URL,
          serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          bucket: process.env.SUPABASE_STORAGE_BUCKET || "finance-uploads",
        }
      : null;

  return {
    mail: savedMail ?? envMail,
    mailSource: savedMail ? "settings" : envMail ? "environment" : "unset",
    storage: savedStorage ?? envStorage,
    storageSource: savedStorage ? "settings" : envStorage ? "environment" : "unset",
  };
});

/**
 * Storage config, or a 503 saying exactly what's missing — an unconfigured
 * deployment should tell the operator where to go, not return a blank 500.
 */
export async function requireStorage(): Promise<StorageConfig> {
  const { storage } = await getSettings();
  if (!storage) {
    throw new ApiError(
      503,
      "File storage isn't set up yet. An admin can add the Supabase credentials under Settings → System."
    );
  }
  return storage;
}
