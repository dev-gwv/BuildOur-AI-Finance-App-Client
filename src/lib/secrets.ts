import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts the credentials held in AppSettings, so a database dump doesn't hand
 * over the mail password and the storage service key in clear text.
 *
 * Pure crypto with no database or request access, which is why it carries no
 * `server-only` marker — that sits on settings.ts, which does the reading.
 *
 * The key is derived from AUTH_SECRET rather than being its own environment
 * variable — one fewer thing for a customer to generate and lose. HKDF with a
 * distinct info string keeps it separate from the key NextAuth uses to sign
 * sessions, so neither can be used to attack the other.
 */
const ALGORITHM = "aes-256-gcm";
const PREFIX = "v1";

function key(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET must be set before storing credentials");
  return Buffer.from(
    hkdfSync("sha256", secret, "finance-app-settings", "credential-encryption", 32)
  );
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(
    ":"
  );
}

/**
 * Returns null rather than throwing when a value can't be read — the usual
 * cause is AUTH_SECRET having been rotated, and the app should carry on and
 * ask for the credential again instead of failing every request.
 */
export function decryptSecret(stored: string | null): string | null {
  if (!stored) return null;

  const [version, iv, tag, ciphertext] = stored.split(":");
  if (version !== PREFIX || !iv || !tag || !ciphertext) return null;

  try {
    const decipher = createDecipheriv(ALGORITHM, key(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/** Shows enough of a stored secret to recognise it, without revealing it. */
export function maskSecret(value: string | null): string | null {
  if (!value) return null;
  return `••••••••${value.slice(-4)}`;
}
