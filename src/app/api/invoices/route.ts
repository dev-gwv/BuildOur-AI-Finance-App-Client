import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireUser, withApiErrors } from "@/lib/api-auth";
import { companyScope, requireCompanyAccess } from "@/lib/access";
import { saveUpload } from "@/lib/storage";

export const GET = withApiErrors(async (req: NextRequest) => {
  const user = await requireUser();
  const scope = await companyScope(user);

  const companyId = new URL(req.url).searchParams.get("companyId");
  if (companyId) await requireCompanyAccess(user, companyId);

  const invoices = await prisma.invoice.findMany({
    // The scope is spread last so a companyId in the query can narrow the
    // result but never widen it past what this user may see.
    where: { ...(companyId ? { companyId } : {}), ...scope },
    orderBy: { createdAt: "desc" },
    include: { createdBy: { select: { name: true } }, company: { select: { name: true } } },
  });

  return NextResponse.json({ invoices });
});

export const POST = withApiErrors(async (req: NextRequest) => {
  const user = await requireUser();
  const form = await req.formData().catch(() => null);
  if (!form) throw new ApiError(400, "Expected a form submission");

  const companyId = String(form.get("companyId") ?? "").trim();
  if (!companyId) throw new ApiError(400, "Choose which business is issuing this invoice");
  await requireCompanyAccess(user, companyId);

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new ApiError(404, "Company not found");

  const invoiceNumber = String(form.get("invoiceNumber") ?? "").trim();
  const invoiceDate = String(form.get("invoiceDate") ?? "");
  const dueDate = String(form.get("dueDate") ?? invoiceDate);
  const customerName = String(form.get("customerName") ?? "").trim();
  const customerAddress = String(form.get("customerAddress") ?? "").trim();
  const customerGstin = form.get("customerGstin") ? String(form.get("customerGstin")).trim() : null;
  const customerEmail = form.get("customerEmail") ? String(form.get("customerEmail")).trim() : null;
  const placeOfSupply = String(form.get("placeOfSupply") ?? "").trim();
  const itemDescription = String(form.get("itemDescription") ?? "").trim();
  const hsnSac = String(form.get("hsnSac") ?? "").trim();
  const qty = Number(form.get("qty") ?? 1);
  const grossAmount = Number(form.get("grossAmount") ?? 0);
  const notes = form.get("notes") ? String(form.get("notes")) : null;
  const terms = form.get("terms") ? String(form.get("terms")) : null;
  const doId = form.get("doId") ? String(form.get("doId")) : null;
  const doDateStr = form.get("doDate") ? String(form.get("doDate")) : "";
  const doFile = form.get("doFile");
  /** Advance already received when the invoice is raised. */
  const advancePaid = Number(form.get("advancePaid") ?? 0);

  // An unregistered seller charges no tax whatever the form says.
  const gstPercent = company.gstRegistered ? Number(form.get("gstPercent") ?? company.defaultGstPercent) : 0;

  if (!invoiceNumber || !invoiceDate || !customerName || !itemDescription) {
    throw new ApiError(400, "Missing required fields");
  }
  if (!(grossAmount > 0)) throw new ApiError(400, "Enter an amount greater than zero");
  if (!(qty > 0)) throw new ApiError(400, "Enter a quantity greater than zero");
  if (Number.isNaN(Date.parse(invoiceDate))) throw new ApiError(400, "Enter a valid invoice date");

  const clash = await prisma.invoice.findUnique({
    where: { companyId_invoiceNumber: { companyId, invoiceNumber } },
  });
  if (clash) throw new ApiError(400, `Invoice ${invoiceNumber} already exists`);

  // Large files (quotation decks) go from the browser straight to storage and
  // arrive here as a name; smaller ones are still proxied through the server.
  let doFilePath: string | null = form.get("doFilePath")
    ? String(form.get("doFilePath")).trim()
    : null;
  if (doFilePath && !/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]{1,5}$/.test(doFilePath)) {
    throw new ApiError(400, "Invalid file reference");
  }
  if (!doFilePath && doFile instanceof File && doFile.size > 0) {
    doFilePath = await saveUpload(doFile);
  }

  // A financed sale is disbursed in full the moment the invoice is raised, so
  // it is settled on issue. Everything else is collected in instalments, and
  // only the advance actually received is recorded.
  const initialPayment = company.settleOnIssue
    ? grossAmount
    : advancePaid > 0
      ? Math.min(advancePaid, grossAmount)
      : 0;

  const invoice = await prisma.invoice.create({
    data: {
      companyId,
      ...(initialPayment > 0
        ? {
            payments: {
              create: {
                amount: initialPayment,
                paidOn: new Date(invoiceDate),
                method: company.settleOnIssue
                  ? (company.settlementLabel ?? "Settled on issue")
                  : "Advance",
              },
            },
          }
        : {}),
      invoiceNumber,
      invoiceDate: new Date(invoiceDate),
      dueDate: new Date(dueDate || invoiceDate),
      customerName,
      customerAddress,
      customerEmail,
      customerGstin,
      placeOfSupply,
      itemDescription,
      hsnSac,
      qty,
      grossAmount,
      gstPercent,
      notes,
      terms,
      doId,
      doDate: doDateStr ? new Date(doDateStr) : null,
      doFilePath,
      createdById: user.id,
    },
  });

  return NextResponse.json({ invoice }, { status: 201 });
});
