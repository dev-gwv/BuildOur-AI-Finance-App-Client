import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { ApiError, withApiErrors } from "@/lib/api-auth";
import { BCRYPT_ROUNDS } from "@/lib/auth";
import { passwordProblem } from "@/lib/password";
import { setupNeeded, setupTokenValid } from "@/lib/setup";
import { ensureBucket } from "@/lib/storage";
import { getSettings } from "@/lib/settings";
import { envStatus } from "@/lib/env";

/**
 * Creates the first admin and the first business, once, on an empty database.
 *
 * Every guard here matters: this endpoint hands out an admin account, so it has
 * to be impossible to reach the moment one exists.
 */
export const POST = withApiErrors(async (req: NextRequest) => {
  if (!(await setupNeeded())) {
    throw new ApiError(403, "Setup has already been completed");
  }

  const status = envStatus();
  if (!status.ok) {
    throw new ApiError(
      400,
      `These environment variables are still missing or invalid: ${status.missing.join(", ")}`
    );
  }

  const body = await req.json().catch(() => null);

  if (!setupTokenValid(body?.setupToken)) {
    throw new ApiError(403, "Setup token is incorrect");
  }

  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const companyName = String(body?.companyName ?? "").trim();
  const gstRegistered = Boolean(body?.gstRegistered);
  const gstin = String(body?.gstin ?? "").trim();

  if (!name) throw new ApiError(400, "Your name is required");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new ApiError(400, "Enter a valid email address");
  }
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, problem);
  if (!companyName) throw new ApiError(400, "Your business name is required");

  // Storage is optional at this point — it can be configured from Settings →
  // System afterwards. If credentials are already present, create the bucket
  // now so a misconfiguration surfaces here rather than on the first upload.
  let storageWarning: string | null = null;
  if ((await getSettings()).storage) {
    try {
      await ensureBucket();
    } catch (err) {
      storageWarning = err instanceof Error ? err.message : "Could not reach storage";
    }
  } else {
    storageWarning =
      "File storage isn't set up yet. Add your Supabase credentials under Settings → System before attaching files.";
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  await prisma.$transaction(async (tx) => {
    // Re-check inside the transaction: two people opening /setup at once must
    // not both get an admin account.
    if ((await tx.user.count()) > 0) {
      throw new ApiError(403, "Setup has already been completed");
    }

    const user = await tx.user.create({
      data: { name, email, passwordHash, role: "ADMIN" },
    });

    const company = await tx.company.create({
      data: {
        name: companyName,
        gstRegistered,
        gstin: gstRegistered && gstin ? gstin : null,
        defaultGstPercent: gstRegistered ? 18 : 0,
        documentTitle: gstRegistered ? "Tax Invoice" : "Invoice",
      },
    });

    // Admins can reach every company already, but an explicit membership keeps
    // the model honest if this account is ever demoted.
    await tx.companyMember.create({
      data: { userId: user.id, companyId: company.id },
    });
  });

  return NextResponse.json({ ok: true, storageWarning });
});
