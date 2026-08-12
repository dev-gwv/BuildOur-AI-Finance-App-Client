import Link from "next/link";
import { Plus, Receipt } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/session";
import { companyScope, getAccessibleCompanyIds } from "@/lib/access";
import { DeleteButton } from "@/components/DeleteButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCurrency, formatDate } from "@/lib/format";

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const user = await requireSessionUser();
  const { company: selected } = await searchParams;

  const accessible = await getAccessibleCompanyIds(user);
  const scope = await companyScope(user);

  const companies = await prisma.company.findMany({
    where: accessible === "ALL" ? {} : { id: { in: accessible } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  // A company id in the query narrows the list; the scope still bounds it, so
  // a guessed id can never widen what comes back.
  const filter = selected && companies.some((c) => c.id === selected) ? selected : undefined;

  const invoices = await prisma.invoice.findMany({
    where: { ...(filter ? { companyId: filter } : {}), ...scope },
    orderBy: { createdAt: "desc" },
    include: {
      createdBy: { select: { name: true } },
      company: { select: { name: true } },
      payments: { select: { amount: true } },
    },
  });

  const newHref = filter ? `/invoices/new?company=${filter}` : "/invoices/new";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Every invoice raised by the businesses you have access to, with payments tracked as they come in"
        actions={
          companies.length > 0 && (
            <Link href={newHref}>
              <Button>
                <Plus className="h-4 w-4" />
                New invoice
              </Button>
            </Link>
          )
        }
      />

      {/* Only worth showing once there's more than one business to switch between. */}
      {companies.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <FilterChip href="/invoices" label="All" active={!filter} />
          {companies.map((c) => (
            <FilterChip
              key={c.id}
              href={`/invoices?company=${c.id}`}
              label={c.name}
              active={filter === c.id}
            />
          ))}
        </div>
      )}

      {companies.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No business set up yet"
          description="An admin needs to add a business under Companies before invoices can be raised."
        />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No invoices yet"
          description="Upload a delivery order or a quotation to raise the first one."
          action={
            <Link href={newHref}>
              <Button size="sm" className="mt-2">
                <Plus className="h-3.5 w-3.5" />
                New invoice
              </Button>
            </Link>
          }
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500 dark:bg-neutral-900/60 dark:text-neutral-400">
              <tr>
                <th className="px-4 py-3 font-medium">Invoice #</th>
                {companies.length > 1 && <th className="px-4 py-3 font-medium">Business</th>}
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-right font-medium">Received</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {invoices.map((inv) => {
                const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
                const balance = Math.round((inv.grossAmount - paid) * 100) / 100;
                return (
                  <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                    <td className="px-4 py-3">
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {inv.invoiceNumber}
                      </Link>
                    </td>
                    {companies.length > 1 && (
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400">
                        {inv.company.name}
                      </td>
                    )}
                    <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400">
                      {inv.customerName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-neutral-600 dark:text-neutral-400">
                      {formatDate(inv.invoiceDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-neutral-900 dark:text-neutral-100">
                      {formatCurrency(inv.grossAmount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(paid)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {balance <= 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                          Paid
                        </span>
                      ) : (
                        <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                          {formatCurrency(balance)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end">
                        {/* Members see no delete control; the route refuses them anyway. */}
                        {user.role === "ADMIN" && (
                          <DeleteButton url={`/api/invoices/${inv.id}`} label={inv.invoiceNumber} />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function FilterChip({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
        active
          ? "bg-indigo-600 text-white"
          : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
      }`}
    >
      {label}
    </Link>
  );
}
