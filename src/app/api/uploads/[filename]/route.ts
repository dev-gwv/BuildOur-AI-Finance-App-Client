import { NextRequest, NextResponse } from "next/server";
import { requireUser, withApiErrors } from "@/lib/api-auth";
import { canReadUpload } from "@/lib/access";
import { readUpload } from "@/lib/storage";

type Params = { params: Promise<{ filename: string }> };

/**
 * The only read path for uploaded files — the bucket itself is private.
 *
 * Every file is reachable only through the company-scoped record that
 * references it, so a member of one company cannot read another's expense
 * screenshots, delivery orders or payment proofs.
 */
export const GET = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireUser();
  const { filename } = await params;

  // Names are minted as `${uuid}${ext}` by the upload path; anything else is
  // someone probing, and would in any case not match a stored record.
  if (!/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]{1,5}$/.test(filename)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!(await canReadUpload(user, filename))) {
    // Same answer whether the file is missing or simply not theirs.
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const file = await readUpload(filename);
  if (!file) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(file.body, {
    headers: {
      "Content-Type": file.contentType,
      // Private: a shared cache must never hold one tenant's proof of payment.
      "Cache-Control": "private, max-age=31536000",
      // These are user-uploaded PDFs and images; never let one execute as a
      // document in the app's own origin.
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${filename}"`,
    },
  });
});
