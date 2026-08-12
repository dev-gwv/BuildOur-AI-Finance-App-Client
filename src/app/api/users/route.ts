import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, withApiErrors } from "@/lib/api-auth";
import { BCRYPT_ROUNDS } from "@/lib/auth";
import { passwordProblem } from "@/lib/password";

export const GET = withApiErrors(async () => {
  await requireAdmin();
  const users = await prisma.user.findMany({
    orderBy: { name: "asc" },
    // Never select passwordHash: this response reaches the browser.
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      companies: { select: { companyId: true } },
    },
  });
  return NextResponse.json({ users });
});

export const POST = withApiErrors(async (req: NextRequest) => {
  await requireAdmin();
  const body = await req.json().catch(() => null);

  const name = String(body?.name ?? "").trim();
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const role = body?.role === "ADMIN" ? "ADMIN" : "MEMBER";

  if (!name) throw new ApiError(400, "Name is required");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new ApiError(400, "Enter a valid email address");
  }

  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, problem);

  if (await prisma.user.findUnique({ where: { email } })) {
    throw new ApiError(400, "A user with this email already exists");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: { name, email, passwordHash, role },
    select: { id: true, name: true, email: true, role: true },
  });

  return NextResponse.json({ user }, { status: 201 });
});
