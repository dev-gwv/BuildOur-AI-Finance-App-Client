import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, withApiErrors } from "@/lib/api-auth";
import { requirePaymentAccess } from "@/lib/access";
import { deleteUpload } from "@/lib/storage";

type Params = { params: Promise<{ id: string }> };

export const DELETE = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireUser();
  const { id } = await params;
  const payment = await requirePaymentAccess(user, id);

  await prisma.payment.delete({ where: { id } });

  // The proof is stored outside the database, so dropping the row alone would
  // leave it billed and unreachable forever.
  if (payment.proofPath) {
    await deleteUpload(payment.proofPath).catch(() => {});
  }

  return NextResponse.json({ ok: true });
});
