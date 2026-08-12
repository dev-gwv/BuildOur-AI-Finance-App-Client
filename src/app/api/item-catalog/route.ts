import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, requireUser, withApiErrors } from "@/lib/api-auth";
import { companyScope, requireCompanyAccess } from "@/lib/access";

export const GET = withApiErrors(async (req: NextRequest) => {
  const user = await requireUser();
  const scope = await companyScope(user);

  const companyId = new URL(req.url).searchParams.get("companyId");
  if (companyId) await requireCompanyAccess(user, companyId);

  const entries = await prisma.itemCatalogEntry.findMany({
    where: { ...(companyId ? { companyId } : {}), ...scope },
    orderBy: { amount: "asc" },
  });
  return NextResponse.json({ entries });
});

export const POST = withApiErrors(async (req: NextRequest) => {
  const user = await requireAdmin();
  const body = await req.json().catch(() => null);

  const companyId = String(body?.companyId ?? "").trim();
  if (!companyId) throw new ApiError(400, "Choose which business this mapping belongs to");
  await requireCompanyAccess(user, companyId);

  const amount = Number(body?.amount ?? 0);
  const itemDescription = String(body?.itemDescription ?? "").trim();
  const hsnSac = String(body?.hsnSac ?? "").trim();

  if (!(amount > 0) || !itemDescription || !hsnSac) {
    throw new ApiError(400, "Amount, item description, and HSN/SAC are required");
  }

  const clash = await prisma.itemCatalogEntry.findUnique({
    where: { companyId_amount: { companyId, amount } },
  });
  if (clash) throw new ApiError(400, `An item is already mapped to ₹${amount}`);

  const entry = await prisma.itemCatalogEntry.create({
    data: { companyId, amount, itemDescription, hsnSac },
  });
  return NextResponse.json({ entry }, { status: 201 });
});
