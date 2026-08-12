import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireUser, withApiErrors } from "@/lib/api-auth";
import { requireInvoiceAccess } from "@/lib/access";
import { deleteUpload } from "@/lib/storage";

type Params = { params: Promise<{ id: string }> };

export const GET = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireUser();
  const { id } = await params;
  await requireInvoiceAccess(user, id);

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { payments: { orderBy: { paidOn: "asc" } } },
  });
  return NextResponse.json({ invoice });
});

/**
 * Deleting an invoice takes its whole payment history with it, which for a
 * filed tax invoice is not something a member should be able to do on their
 * own — so it is restricted to admins on top of the company check.
 */
export const DELETE = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireUser();
  const { id } = await params;
  await requireInvoiceAccess(user, id);

  if (user.role !== "ADMIN") {
    throw new ApiError(403, "Only an admin can delete an invoice");
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    select: { doFilePath: true, payments: { select: { proofPath: true } } },
  });
  if (!invoice) throw new ApiError(404, "Invoice not found");

  await prisma.invoice.delete({ where: { id } });

  // Files live outside the database, so dropping the rows alone would leave
  // them billed and unreachable forever.
  const orphaned = [invoice.doFilePath, ...invoice.payments.map((p) => p.proofPath)];
  await Promise.all(
    orphaned.filter((n): n is string => !!n).map((n) => deleteUpload(n).catch(() => {}))
  );

  return NextResponse.json({ ok: true });
});
