import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { requireCompanyAccess } from "@/lib/access";

export const POST = withApiErrors(async (req: NextRequest) => {
  const user = await requireAdmin();
  const body = await req.json().catch(() => null);

  const companyId = String(body?.companyId ?? "");
  const name = String(body?.name ?? "").trim();
  const chargePercent = Number(body?.chargePercent ?? 0);

  if (!companyId || !name) throw new ApiError(400, "Company and name are required");
  if (!(chargePercent >= 0 && chargePercent <= 100)) {
    throw new ApiError(400, "Charge percent must be between 0 and 100");
  }
  await requireCompanyAccess(user, companyId);

  const gateway = await prisma.gateway.create({
    data: { companyId, name, chargePercent },
  });
  return NextResponse.json({ gateway }, { status: 201 });
});
