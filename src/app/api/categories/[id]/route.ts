import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { requireCompanyAccess } from "@/lib/access";

type Params = { params: Promise<{ id: string }> };

export const DELETE = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireAdmin();
  const { id } = await params;

  const category = await prisma.category.findUnique({
    where: { id },
    select: { companyId: true, _count: { select: { expenses: true } } },
  });
  if (!category) throw new ApiError(404, "Not found");
  await requireCompanyAccess(user, category.companyId);

  // The database refuses this anyway; say why instead of returning a 500.
  if (category._count.expenses > 0) {
    throw new ApiError(
      400,
      `This category is used by ${category._count.expenses} expenses. Recategorise them first.`
    );
  }

  await prisma.category.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
