import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { requireCompanyAccess } from "@/lib/access";

export const POST = withApiErrors(async (req: NextRequest) => {
  const user = await requireAdmin();
  const body = await req.json().catch(() => null);

  const companyId = String(body?.companyId ?? "");
  const name = String(body?.name ?? "").trim();

  if (!companyId || !name) throw new ApiError(400, "Company and name are required");
  await requireCompanyAccess(user, companyId);

  const clash = await prisma.category.findUnique({
    where: { companyId_name: { companyId, name } },
  });
  if (clash) throw new ApiError(400, `${name} already exists for this business`);

  const category = await prisma.category.create({ data: { companyId, name } });
  return NextResponse.json({ category }, { status: 201 });
});
