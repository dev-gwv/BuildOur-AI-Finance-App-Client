import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, requireAdmin, requireUser, withApiErrors } from "@/lib/api-auth";
import { requireCompanyAccess } from "@/lib/access";

type Params = { params: Promise<{ id: string }> };

// Logo and signature are inlined into every rendered invoice as data URIs, so
// a heavy image would bloat each page and each email.
const MAX_IMAGE_BYTES = 500 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const GET = withApiErrors(async (_req: NextRequest, { params }: Params) => {
  const user = await requireUser();
  const { id } = await params;
  await requireCompanyAccess(user, id);

  const company = await prisma.company.findUnique({
    where: { id },
    include: {
      gateways: { orderBy: { name: "asc" } },
      categories: { orderBy: { name: "asc" } },
    },
  });
  if (!company) throw new ApiError(404, "Not found");

  return NextResponse.json({ company });
});

/** Reads an uploaded image back as a data URI, or throws if it isn't usable. */
async function imageDataUri(value: FormDataEntryValue | null): Promise<string | undefined> {
  if (!(value instanceof File) || value.size === 0) return undefined;
  if (!ALLOWED_IMAGE_TYPES.includes(value.type)) {
    throw new ApiError(400, "Image must be a PNG, JPG, or WebP");
  }
  if (value.size > MAX_IMAGE_BYTES) {
    throw new ApiError(400, "Image must be under 500 KB");
  }
  const base64 = Buffer.from(await value.arrayBuffer()).toString("base64");
  return `data:${value.type};base64,${base64}`;
}

/**
 * Everything that makes an invoice look like this business's invoice — its
 * legal identity, tax registration, numbering, bank block and covering email.
 * These used to be hard-coded in source and in a single global settings row.
 */
export const PATCH = withApiErrors(async (req: NextRequest, { params }: Params) => {
  const user = await requireAdmin();
  const { id } = await params;
  await requireCompanyAccess(user, id);

  const form = await req.formData().catch(() => null);
  if (!form) throw new ApiError(400, "Expected a form submission");

  const text = (key: string) => (form.has(key) ? String(form.get(key)).trim() : undefined);
  const optional = (key: string) => {
    const value = text(key);
    return value === undefined ? undefined : value || null;
  };

  const data: Record<string, unknown> = {};

  const name = text("name");
  if (name !== undefined) {
    if (!name) throw new ApiError(400, "Name is required");
    data.name = name;
  }

  if (form.has("defaultGstPercent")) {
    const percent = Number(form.get("defaultGstPercent"));
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new ApiError(400, "GST percent must be between 0 and 100");
    }
    data.defaultGstPercent = percent;
  }

  if (form.has("invoiceStartNumber")) {
    const start = Number(form.get("invoiceStartNumber"));
    if (!Number.isInteger(start) || start < 1) {
      throw new ApiError(400, "Starting invoice number must be a whole number of 1 or more");
    }
    data.invoiceStartNumber = start;
  }

  for (const key of ["headerColor", "accentColor"] as const) {
    const value = text(key);
    if (value !== undefined) {
      if (!HEX_COLOR.test(value)) throw new ApiError(400, "Colours must be a hex value like #4f46e5");
      data[key] = value;
    }
  }

  if (form.has("gstRegistered")) {
    const registered = form.get("gstRegistered") === "true";
    data.gstRegistered = registered;
    // An unregistered seller must not carry a GSTIN or title the document
    // "Tax Invoice" — clear both rather than leaving a stale value to print.
    if (!registered) {
      data.gstin = null;
      data.documentTitle = "Invoice";
    }
  }

  for (const key of [
    "legalName",
    "gstin",
    "cin",
    "placeOfSupply",
    "terms",
    "notes",
    "settlementLabel",
    "emailSubject",
    "emailBody",
    "bankAccountName",
    "bankAccountNumber",
    "bankIfsc",
    "bankAccountType",
    "bankName",
  ] as const) {
    const value = optional(key);
    if (value !== undefined && data[key] === undefined) data[key] = value;
  }

  for (const key of ["documentTitle", "invoicePrefix"] as const) {
    const value = text(key);
    if (value && data[key] === undefined) data[key] = value;
  }

  if (form.has("addressLines")) {
    data.addressLines = String(form.get("addressLines"))
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  if (form.has("settleOnIssue")) data.settleOnIssue = form.get("settleOnIssue") === "true";

  // An explicit removal clears the image; an upload replaces it; neither leaves
  // whatever is stored alone, so saving text fields never disturbs it.
  if (form.get("removeSignature") === "true") data.signatureDataUri = null;
  else {
    const signature = await imageDataUri(form.get("signature"));
    if (signature) data.signatureDataUri = signature;
  }

  if (form.get("removeLogo") === "true") data.logoDataUri = null;
  else {
    const logo = await imageDataUri(form.get("logo"));
    if (logo) data.logoDataUri = logo;
  }

  const company = await prisma.company.update({ where: { id }, data });
  return NextResponse.json({ company });
});

/**
 * Cascades to this company's members, gateways, categories, expenses, invoices
 * and payments, so it is restricted to admins and asks the caller to confirm
 * the name they are destroying.
 */
export const DELETE = withApiErrors(async (req: NextRequest, { params }: Params) => {
  const user = await requireAdmin();
  const { id } = await params;
  await requireCompanyAccess(user, id);

  const company = await prisma.company.findUnique({
    where: { id },
    select: { name: true, _count: { select: { invoices: true, expenses: true } } },
  });
  if (!company) throw new ApiError(404, "Not found");

  const confirm = new URL(req.url).searchParams.get("confirm");
  if (confirm !== company.name) {
    throw new ApiError(
      400,
      `This will permanently delete ${company._count.invoices} invoices and ` +
        `${company._count.expenses} expenses. Confirm by passing the company's exact name.`
    );
  }

  await prisma.company.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});
