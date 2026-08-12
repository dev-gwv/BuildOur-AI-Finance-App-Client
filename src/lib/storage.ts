import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireStorage, type StorageConfig } from "@/lib/settings";

/**
 * Uploaded files live in a **private** Supabase Storage bucket. The database
 * stores only the generated filename; the bytes never touch the application
 * server's disk, and the only read path is /api/uploads/[filename], which
 * checks company membership first.
 */

/** What a customer is allowed to attach: proofs, delivery orders, quotations. */
const EXTENSION_BY_TYPE: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

export const ALLOWED_UPLOAD_TYPES = Object.keys(EXTENSION_BY_TYPE);
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/**
 * Not memoised across requests: the credentials can be changed from Settings,
 * and a cached client would keep using the old ones until the instance died.
 * Building a Supabase client is just object construction — no connection is
 * opened — so this costs nothing worth caching.
 */
function clientFor(config: StorageConfig) {
  return createClient(config.url, config.serviceKey, {
    // No user sessions here — this client acts as the service role, and
    // persisting or refreshing a session on a serverless instance is pointless.
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function storage() {
  const config = await requireStorage();
  return clientFor(config).storage.from(config.bucket);
}

/**
 * Rejects anything that isn't an allowed type or is over the size cap, and
 * returns the name the file will be stored under.
 *
 * The extension comes from the declared content type, not from the name the
 * browser sent — so a stored file's name can never disagree with its bytes,
 * and `/api/uploads` always serves a type it knows how to label.
 */
export function uploadName(file: File): string {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
    throw new Error("Attach a PDF, PNG, JPG or WebP file");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`Files must be under ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB`);
  }
  return `${crypto.randomUUID()}${EXTENSION_BY_TYPE[file.type]}`;
}

/** Uploads a file through the server and returns its opaque stored name. */
export async function saveUpload(file: File): Promise<string> {
  const name = uploadName(file);
  const { error } = await (await storage()).upload(name, file, {
    contentType: file.type,
    // Names are random, so a collision means something is badly wrong —
    // better to fail than to overwrite another record's file.
    upsert: false,
  });
  if (error) throw new Error(`Could not store the file: ${error.message}`);
  return name;
}

export async function deleteUpload(name: string): Promise<void> {
  await (await storage()).remove([name]);
}

/** Streams a stored file back, for proxying through the authenticated route. */
export async function readUpload(
  name: string
): Promise<{ body: ReadableStream<Uint8Array>; contentType: string } | null> {
  const { data, error } = await (await storage()).download(name);
  if (error || !data) return null;
  return {
    body: data.stream() as ReadableStream<Uint8Array>,
    contentType: data.type || "application/octet-stream",
  };
}

/**
 * Mints a short-lived URL the browser can PUT a large file to directly.
 *
 * Quotation decks run to tens of megabytes, well past the ~4.5 MB a serverless
 * function may receive, so those bytes have to bypass the server entirely. The
 * URL is valid for one upload to one path, and carries no other authority.
 */
export async function createUploadUrl(
  contentType: string
): Promise<{ signedUrl: string; name: string }> {
  const extension = EXTENSION_BY_TYPE[contentType];
  if (!extension) throw new Error("Attach a PDF, PNG, JPG or WebP file");

  const name = `${crypto.randomUUID()}${extension}`;
  const { data, error } = await (await storage()).createSignedUploadUrl(name);
  if (error || !data) throw new Error(`Could not start the upload: ${error?.message}`);
  return { signedUrl: data.signedUrl, name };
}

/**
 * Creates the private bucket if it isn't there yet, so a new customer doesn't
 * have to click through the Supabase dashboard to make one.
 *
 * Takes the config explicitly so the settings screen can verify credentials
 * that haven't been saved yet.
 */
export async function ensureBucket(config?: StorageConfig): Promise<void> {
  const resolved = config ?? (await requireStorage());
  const admin = clientFor(resolved);

  const { data } = await admin.storage.getBucket(resolved.bucket);
  if (data) return;

  const { error } = await admin.storage.createBucket(resolved.bucket, {
    public: false,
    allowedMimeTypes: ALLOWED_UPLOAD_TYPES,
    fileSizeLimit: MAX_UPLOAD_BYTES,
  });
  // A parallel request may have won the race; that's fine.
  if (error && !/exists/i.test(error.message)) {
    throw new Error(`Could not create the storage bucket: ${error.message}`);
  }
}
