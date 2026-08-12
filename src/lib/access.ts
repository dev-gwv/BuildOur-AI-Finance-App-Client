import "server-only";
import { prisma } from "@/lib/prisma";
import { ApiError, type SessionUser } from "@/lib/api-auth";

export type { SessionUser };

/** Returns "ALL" for admins, or a list of company ids a member can access. */
export async function getAccessibleCompanyIds(
  user: SessionUser
): Promise<string[] | "ALL"> {
  if (user.role === "ADMIN") return "ALL";
  const memberships = await prisma.companyMember.findMany({
    where: { userId: user.id },
    select: { companyId: true },
  });
  return memberships.map((m) => m.companyId);
}

export async function canAccessCompany(
  user: SessionUser,
  companyId: string
): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  const membership = await prisma.companyMember.findUnique({
    where: { userId_companyId: { userId: user.id, companyId } },
  });
  return !!membership;
}

/** Same check, as a guard: throws 403 rather than returning false. */
export async function requireCompanyAccess(
  user: SessionUser,
  companyId: string
): Promise<void> {
  if (!(await canAccessCompany(user, companyId))) {
    throw new ApiError(403, "No access to this company");
  }
}

/**
 * A `where` fragment restricting any company-scoped query to what this user may
 * see. Spread it into the query rather than filtering afterwards, so a row the
 * caller has no right to never leaves the database.
 */
export async function companyScope(
  user: SessionUser
): Promise<Record<string, never> | { companyId: { in: string[] } }> {
  const accessible = await getAccessibleCompanyIds(user);
  return accessible === "ALL" ? {} : { companyId: { in: accessible } };
}

/**
 * Resolves an invoice the caller is allowed to act on.
 *
 * Deliberately answers 404 for an invoice in someone else's company, the same
 * as one that doesn't exist — a distinct 403 would confirm that the id is real
 * and let an outsider enumerate the deployment's invoices.
 */
export async function requireInvoiceAccess(
  user: SessionUser,
  invoiceId: string
): Promise<{ id: string; companyId: string }> {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, companyId: true },
  });
  if (!invoice || !(await canAccessCompany(user, invoice.companyId))) {
    throw new ApiError(404, "Invoice not found");
  }
  return invoice;
}

/** As above, for a payment — tenancy is inherited from its invoice. */
export async function requirePaymentAccess(
  user: SessionUser,
  paymentId: string
): Promise<{ id: string; proofPath: string | null; companyId: string }> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, proofPath: true, invoice: { select: { companyId: true } } },
  });
  if (!payment || !(await canAccessCompany(user, payment.invoice.companyId))) {
    throw new ApiError(404, "Payment not found");
  }
  return { id: payment.id, proofPath: payment.proofPath, companyId: payment.invoice.companyId };
}

/**
 * Resolves the category and gateway an expense is being filed against, and
 * returns the gateway's charge rate.
 *
 * Both ids arrive from the client, and passing the company check on the expense
 * itself says nothing about them — without this, a member of one company could
 * file an expense against another company's category or gateway, quietly
 * corrupting both businesses' reports.
 */
export async function resolveExpenseRefs(
  companyId: string,
  categoryId: string,
  gatewayId: string | null
): Promise<{ gatewayChargePercent: number }> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { companyId: true },
  });
  if (!category || category.companyId !== companyId) {
    throw new ApiError(400, "That category doesn't belong to this business");
  }

  if (!gatewayId) return { gatewayChargePercent: 0 };

  const gateway = await prisma.gateway.findUnique({
    where: { id: gatewayId },
    select: { companyId: true, chargePercent: true },
  });
  if (!gateway || gateway.companyId !== companyId) {
    throw new ApiError(400, "That payment gateway doesn't belong to this business");
  }
  return { gatewayChargePercent: gateway.chargePercent };
}

/**
 * Whether the caller may read a stored file. Every uploaded file hangs off a
 * company-scoped record, so the answer is the company check for whichever
 * record references it. A file no record points at is treated as missing.
 */
export async function canReadUpload(
  user: SessionUser,
  filename: string
): Promise<boolean> {
  const [expense, invoice, payment] = await Promise.all([
    prisma.expense.findFirst({
      where: { screenshotPath: filename },
      select: { companyId: true },
    }),
    prisma.invoice.findFirst({
      where: { doFilePath: filename },
      select: { companyId: true },
    }),
    prisma.payment.findFirst({
      where: { proofPath: filename },
      select: { invoice: { select: { companyId: true } } },
    }),
  ]);

  const companyId =
    expense?.companyId ?? invoice?.companyId ?? payment?.invoice.companyId ?? null;
  if (!companyId) return false;

  return canAccessCompany(user, companyId);
}
