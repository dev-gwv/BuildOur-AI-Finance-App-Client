import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, requireUser, withApiErrors } from "@/lib/api-auth";
import { getAccessibleCompanyIds } from "@/lib/access";

export const GET = withApiErrors(async () => {
  const user = await requireUser();
  const accessible = await getAccessibleCompanyIds(user);

  const companies = await prisma.company.findMany({
    where: accessible === "ALL" ? {} : { id: { in: accessible } },
    orderBy: { name: "asc" },
    // Deliberately narrow: the logo and signature are base64 blobs, and a list
    // response has no use for them.
    select: {
      id: true,
      name: true,
      legalName: true,
      gstRegistered: true,
      defaultGstPercent: true,
      documentTitle: true,
      settleOnIssue: true,
      _count: { select: { expenses: true, invoices: true } },
    },
  });

  return NextResponse.json({ companies });
});

export const POST = withApiErrors(async (req: NextRequest) => {
  await requireAdmin();
  const body = await req.json().catch(() => null);

  const name = String(body?.name ?? "").trim();
  const defaultGstPercent = Number(body?.defaultGstPercent ?? 18);
  const gstRegistered = Boolean(body?.gstRegistered);

  if (!name) throw new ApiError(400, "Name is required");
  if (!Number.isFinite(defaultGstPercent) || defaultGstPercent < 0 || defaultGstPercent > 100) {
    throw new ApiError(400, "GST percent must be between 0 and 100");
  }

  // The rate is kept whatever the registration status, so switching the toggle
  // on in Invoice Settings doesn't lose what was typed here.
  const company = await prisma.company.create({
    data: {
      name,
      defaultGstPercent,
      gstRegistered,
      // Only a registered seller may call the document a tax invoice.
      documentTitle: gstRegistered ? "Tax Invoice" : "Invoice",
    },
  });

  return NextResponse.json({ company }, { status: 201 });
});
