import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { requireCompanyAccess } from "@/lib/access";

type Params = { params: Promise<{ id: string }> };

export const DELETE = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireAdmin();
  const { id } = await params;

  const entry = await prisma.itemCatalogEntry.findUnique({
    where: { id },
    select: { companyId: true },
  });
  if (!entry) throw new ApiError(404, "Not found");
  await requireCompanyAccess(user, entry.companyId);

  await prisma.itemCatalogEntry.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
