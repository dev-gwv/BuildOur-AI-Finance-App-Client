import { NextRequest, NextResponse } from "next/server";
import { ApiError, requireUser, withApiErrors } from "@/lib/api-auth";
import { withinLimit } from "@/lib/rateLimit";
import { ALLOWED_UPLOAD_TYPES, createUploadUrl } from "@/lib/storage";

/** Generous for a person attaching files, useless for filling a bucket. */
const MAX_URLS = 60;
const WINDOW_MS = 60 * 60 * 1000;

/**
 * Mints a one-shot URL the browser uploads a large file to directly.
 *
 * Only the URL is issued here — the bytes never reach this function, because a
 * quotation deck is far larger than the ~4.5 MB a serverless function may
 * receive. This is therefore the point at which the caller is checked.
 */
export const POST = withApiErrors(async (req: NextRequest) => {
  const user = await requireUser();

  // Each URL is a licence to write up to 50 MB into the bucket, and nothing
  // afterwards ties it to a saved record — so an authenticated account could
  // otherwise run up the storage bill unattended.
  if (!(await withinLimit(`upload:${user.id}`, MAX_URLS, WINDOW_MS))) {
    throw new ApiError(429, "Too many uploads started. Please wait a few minutes and try again.");
  }

  const body = await req.json().catch(() => null);
  const contentType = String(body?.contentType ?? "");
  if (!ALLOWED_UPLOAD_TYPES.includes(contentType)) {
    throw new ApiError(400, "Attach a PDF, PNG, JPG or WebP file");
  }

  const { signedUrl, name } = await createUploadUrl(contentType);
  return NextResponse.json({ signedUrl, name });
});
