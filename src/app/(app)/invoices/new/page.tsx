import Link from "next/link";
import { Building2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/session";
import { canAccessCompany, getAccessibleCompanyIds } from "@/lib/access";
import { brandOf, nextInvoiceNumber } from "@/lib/brand";
import { InvoiceForm } from "@/components/InvoiceForm";
import { QuotationInvoiceForm } from "@/components/QuotationInvoiceForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const user = await requireSessionUser();
  const { company: requested } = await searchParams;

  const accessible = await getAccessibleCompanyIds(user);
  const companies = await prisma.company.findMany({
    where: accessible === "ALL" ? {} : { id: { in: accessible } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, gstRegistered: true, settleOnIssue: true },
  });

  if (companies.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No business set up yet"
        description="An admin needs to add a business under Companies before invoices can be raised."
      />
    );
  }

  // With one business there's nothing to choose, so skip straight to the form.
  const companyId =
    requested && (await canAccessCompany(user, requested))
      ? requested
      : companies.length === 1
        ? companies[0].id
        : null;

  if (!companyId) {
    return (
      <div className="space-y-6">
        <PageHeader title="New invoice" description="Which business is issuing it?" />
        <div className="grid gap-3 sm:grid-cols-2">
          {companies.map((c) => (
            <Link key={c.id} href={`/invoices/new?company=${c.id}`}>
              <Card className="transition-colors hover:border-indigo-400">
                <CardBody className="flex items-center gap-3">
                  <Building2 className="h-5 w-5 text-indigo-500" />
                  <div>
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {c.name}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {c.gstRegistered ? "GST registered · tax invoice" : "Not GST registered"}
                    </p>
                  </div>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return <EmptyState icon={Building2} title="Business not found" description="It may have been deleted." />;
  }

  const brand = brandOf(company);

  const [last, catalog] = await Promise.all([
    prisma.invoice.findFirst({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      select: { invoiceNumber: true },
    }),
    prisma.itemCatalogEntry.findMany({ where: { companyId }, orderBy: { amount: "asc" } }),
  ]);

  const formCompany = {
    id: company.id,
    name: brand.name,
    gstRegistered: company.gstRegistered,
    defaultGstPercent: company.defaultGstPercent,
    placeOfSupply: company.placeOfSupply,
  };
  const shared = {
    company: formCompany,
    suggestedNumber: nextInvoiceNumber(brand, last?.invoiceNumber ?? null),
    defaultTerms: company.terms ?? "",
    defaultNotes: company.notes ?? "Thank you for your business.",
  };

  // A business whose sales are financed and settled on issue works from a
  // delivery order; one collecting instalments works from a quotation.
  // ponytail: derived from settleOnIssue rather than its own column — add an
  // explicit invoiceFlow field if a customer ever needs both on one business.
  return (
    <div className="space-y-6">
      <PageHeader
        title="New invoice"
        description={
          company.settleOnIssue
            ? `${brand.name} — upload the delivery order or the customer's GST certificate`
            : `${brand.name} — upload the quotation and record any advance received`
        }
      />
      {company.settleOnIssue ? (
        <InvoiceForm {...shared} catalog={catalog} />
      ) : (
        <QuotationInvoiceForm {...shared} />
      )}
    </div>
  );
}
