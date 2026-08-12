import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { requireCompanyAccess } from "@/lib/access";

type Params = { params: Promise<{ id: string }> };

/** Reads the target user and company, rejecting ids that don't exist. */
async function resolve(userId: string, companyId: string | null, admin: { id: string; role: string }) {
  if (!companyId) throw new ApiError(400, "companyId is required");

  const [user, company] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.company.findUnique({ where: { id: companyId }, select: { id: true } }),
  ]);
  if (!user) throw new ApiError(404, "User not found");
  if (!company) throw new ApiError(404, "Company not found");

  // An admin can only grant access to a company they can reach themselves.
  await requireCompanyAccess(admin, companyId);
}

export const POST = withApiErrors(async (req: NextRequest, { params }: Params) => {
  const admin = await requireAdmin();
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const companyId = body?.companyId ? String(body.companyId) : null;

  await resolve(id, companyId, admin);

  await prisma.companyMember.upsert({
    where: { userId_companyId: { userId: id, companyId: companyId! } },
    create: { userId: id, companyId: companyId! },
    update: {},
  });

  return NextResponse.json({ ok: true }, { status: 201 });
});

export const DELETE = withApiErrors(async (req: NextRequest, { params }: Params) => {
  const admin = await requireAdmin();
  const { id } = await params;
  const companyId = new URL(req.url).searchParams.get("companyId");

  await resolve(id, companyId, admin);

  await prisma.companyMember.deleteMany({ where: { userId: id, companyId: companyId! } });
  return NextResponse.json({ ok: true });
});
