import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, ListChecks } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/session";
import { canAccessCompany, getAccessibleCompanyIds } from "@/lib/access";
import { CompanySettingsForm } from "@/components/CompanySettingsForm";
import { InlineCreateForm } from "@/components/InlineCreateForm";
import { DeleteButton } from "@/components/DeleteButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCurrency } from "@/lib/format";

export default async function InvoicingSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const user = await requireSessionUser();
  if (user.role !== "ADMIN") redirect("/dashboard");

  const { company: requested } = await searchParams;
  const accessible = await getAccessibleCompanyIds(user);

  const companies = await prisma.company.findMany({
    where: accessible === "ALL" ? {} : { id: { in: accessible } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  if (companies.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No business set up yet"
        description="Add one under Companies first, then come back to configure how its invoices look."
      />
    );
  }

  const companyId =
    requested && (await canAccessCompany(user, requested)) ? requested : companies[0].id;

  const [company, catalog] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId } }),
    prisma.itemCatalogEntry.findMany({ where: { companyId }, orderBy: { amount: "asc" } }),
  ]);
  if (!company) redirect("/settings/invoicing");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoice settings"
        description="How this business identifies itself on every invoice it raises"
      />

      {/* Only worth showing once there's more than one business to configure. */}
      {companies.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {companies.map((c) => (
            <Link
              key={c.id}
              href={`/settings/invoicing?company=${c.id}`}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                c.id === companyId
                  ? "bg-indigo-600 text-white"
                  : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
              }`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      )}

      <CompanySettingsForm company={company} />

      {/* Only used by the delivery-order flow, where the source document states
          a price but never names the product. */}
      {company.settleOnIssue && (
        <Card>
          <CardHeader className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
              Item catalog
            </h2>
          </CardHeader>
          <CardBody className="space-y-4">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              A financier&apos;s delivery order only ever states the loan amount, never the product.
              Map each exact amount to what it actually sells as, and the invoice form will fill in
              the item the moment a delivery order with that amount is uploaded.
            </p>

            {catalog.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="No mappings yet"
                description="Add your first amount → item mapping below."
              />
            ) : (
              <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {catalog.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                        {formatCurrency(entry.amount)}
                      </span>
                      <span className="ml-2 text-neutral-600 dark:text-neutral-400">
                        {entry.itemDescription}
                      </span>
                      <span className="ml-2 text-xs text-neutral-400">HSN/SAC {entry.hsnSac}</span>
                    </div>
                    <DeleteButton
                      url={`/api/item-catalog/${entry.id}`}
                      label={entry.itemDescription}
                    />
                  </li>
                ))}
              </ul>
            )}

            <InlineCreateForm
              url="/api/item-catalog"
              submitLabel="Add mapping"
              successMessage="Item mapping added"
              extra={{ companyId }}
              fields={[
                { name: "amount", type: "number", step: "0.01", placeholder: "Loan amount (e.g. 117999)" },
                { name: "itemDescription", placeholder: "Item name" },
                { name: "hsnSac", placeholder: "HSN/SAC (e.g. 999259)" },
              ]}
            />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
