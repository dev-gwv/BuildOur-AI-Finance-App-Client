import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/session";
import { canAccessCompany } from "@/lib/access";
import { brandOf } from "@/lib/brand";
import { InvoiceDocument } from "@/components/InvoiceDocument";
import { PaymentsPanel } from "@/components/PaymentsPanel";
import { PrintButton } from "@/components/PrintButton";
import { SendInvoiceEmail } from "@/components/SendInvoiceEmail";
import { PageHeader } from "@/components/ui/PageHeader";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSessionUser();
  const { id } = await params;

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { payments: { orderBy: { paidOn: "asc" } }, company: true },
  });

  // An invoice in a company this user isn't a member of is treated as missing,
  // so the page can't be used to confirm that an id exists.
  if (!invoice || !(await canAccessCompany(user, invoice.companyId))) notFound();

  const brand = brandOf(invoice.company);

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title={invoice.invoiceNumber}
          description={`${invoice.customerName} · ${brand.name}`}
          actions={
            <>
              {invoice.doFilePath && (
                <Link
                  href={`/api/uploads/${invoice.doFilePath}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <FileText className="h-4 w-4" />
                  View source document
                </Link>
              )}
              <SendInvoiceEmail
                invoiceId={invoice.id}
                customerEmail={invoice.customerEmail}
                sentAt={invoice.emailSentAt}
              />
              <PrintButton />
            </>
          }
        />
      </div>

      {/* Only meaningful where the balance is collected over time — a sale
          settled on issue has one payment and nothing left to record. */}
      {!brand.settleOnIssue && (
        <PaymentsPanel
          invoiceId={invoice.id}
          total={invoice.grossAmount}
          payments={invoice.payments}
        />
      )}

      <InvoiceDocument invoice={invoice} brand={brand} payments={invoice.payments} />
    </div>
  );
}
