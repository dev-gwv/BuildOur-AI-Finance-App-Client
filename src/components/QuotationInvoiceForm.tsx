"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, FileCheck2, SlidersHorizontal, UploadCloud } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { calculateInvoiceBreakup } from "@/lib/invoiceCalc";
import { parseQuotationText } from "@/lib/parseQuotation";
import { extractPdfTextInBrowser, uploadDirect } from "@/lib/clientUpload";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import type { InvoicingCompany } from "@/components/InvoiceForm";

const inputClass =
  "mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-neutral-700 dark:bg-neutral-950";
const labelClass = "block text-sm font-medium text-neutral-700 dark:text-neutral-300";

/**
 * Raises an invoice from a quotation deck, with the balance collected in
 * instalments. The deck is read and uploaded in the browser because these
 * files run to tens of megabytes, far past what a serverless function may
 * receive.
 */
export function QuotationInvoiceForm({
  company,
  suggestedNumber,
  defaultTerms,
  defaultNotes,
}: {
  company: InvoicingCompany;
  suggestedNumber: string;
  defaultTerms: string;
  defaultNotes: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);

  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [pending, setPending] = useState(false);
  const [readIt, setReadIt] = useState(false);

  const [invoiceNumber, setInvoiceNumber] = useState(suggestedNumber);
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [dueDate, setDueDate] = useState(today);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [qty, setQty] = useState("1");
  const [grossAmount, setGrossAmount] = useState("");
  const [advancePaid, setAdvancePaid] = useState("");
  const [notes, setNotes] = useState(defaultNotes);
  const [terms, setTerms] = useState(defaultTerms);
  // Collecting in instalments says nothing about tax registration: a
  // GST-registered business can bill this way too, and its invoice must still
  // carry a real breakup rather than a 0% one under a "Tax Invoice" heading.
  const [gstPercent, setGstPercent] = useState(
    String(company.gstRegistered ? company.defaultGstPercent : 0)
  );
  const [placeOfSupply, setPlaceOfSupply] = useState(company.placeOfSupply ?? "");
  const [hsnSac, setHsnSac] = useState("");

  const total = Number(grossAmount) || 0;
  const advance = Number(advancePaid) || 0;
  const balance = Math.max(Math.round((total - advance) * 100) / 100, 0);
  const breakup = calculateInvoiceBreakup({
    grossAmount: total,
    gstPercent: company.gstRegistered ? Number(gstPercent) || 0 : 0,
    qty: Number(qty) || 1,
  });
  const ready = Boolean(customerName && itemDescription && total > 0);

  async function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    setParsing(true);
    try {
      // Parsed here in the browser rather than server-side: these decks are
      // tens of megabytes, far past what a serverless function may receive.
      const text = await extractPdfTextInBrowser(picked);
      const parsed = parseQuotationText(text, picked.name);
      setReadIt(true);
      if (parsed.clientName) setCustomerName(parsed.clientName);
      if (parsed.totalAmount) setGrossAmount(String(parsed.totalAmount));
      if (parsed.events?.length) {
        setItemDescription(parsed.events.join(", "));
      }
      toast.success(
        parsed.totalAmount
          ? "Quotation read — check the details and generate the invoice"
          : "Quotation read, but no total found — please enter the amount"
      );
    } catch {
      toast.error("Couldn't read that PDF — please fill in the details manually");
    } finally {
      setParsing(false);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    try {
      const body = new FormData();
      body.append("companyId", company.id);
      body.append("invoiceNumber", invoiceNumber);
      body.append("invoiceDate", invoiceDate);
      body.append("dueDate", dueDate);
      body.append("customerName", customerName);
      body.append("customerEmail", customerEmail);
      body.append("customerAddress", customerAddress);
      body.append("placeOfSupply", placeOfSupply);
      body.append("itemDescription", itemDescription);
      body.append("hsnSac", hsnSac);
      body.append("qty", qty);
      body.append("grossAmount", grossAmount);
      body.append("gstPercent", gstPercent);
      body.append("advancePaid", String(advance));
      body.append("notes", notes);
      body.append("terms", terms);

      // Sent straight to storage from here for the same size reason; the
      // invoice only needs the resulting file name.
      if (file) {
        try {
          body.append("doFilePath", await uploadDirect(file));
        } catch {
          toast.info("Invoice saved, but the quotation file couldn't be attached");
        }
      }

      const res = await fetch("/api/invoices", { method: "POST", body });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error ?? "Something went wrong");
        return;
      }
      const { invoice } = await res.json();
      toast.success("Invoice generated");
      router.push(`/invoices/${invoice.id}`);
    } catch {
      toast.error("Network error — please try again");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="grid gap-6">
        <Card>
          <CardBody>
            <label
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
                file
                  ? "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/20"
                  : "border-neutral-300 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-neutral-700 dark:hover:bg-indigo-950/20"
              }`}
            >
              {file ? (
                <FileCheck2 className="h-7 w-7 text-emerald-500" />
              ) : (
                <UploadCloud className="h-7 w-7 text-neutral-400" />
              )}
              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                {file ? file.name : "Upload the quotation (PDF)"}
              </span>
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                {parsing
                  ? "Reading the quotation…"
                  : file
                    ? "Click to choose a different file"
                    : "Customer name, line items and total fill in automatically"}
              </span>
              <input type="file" accept="application/pdf" className="hidden" onChange={onFileChange} />
            </label>
          </CardBody>
        </Card>

        {/* Always shown. These are the only fields for the customer, item and
            amount, so hiding them until a PDF had been read left anyone
            without a quotation with nowhere to type and no way to continue. */}
        <Card className={ready ? "border-emerald-200 dark:border-emerald-900" : "border-amber-200 dark:border-amber-900"}>
            <CardHeader>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                {ready ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-amber-500" />
                )}
                {ready ? "Ready to generate" : readIt ? "Fill in what's missing" : "Invoice details"}
              </h2>
            </CardHeader>
            <CardBody className="grid gap-4">
              <div>
                <label className={labelClass}>Bill to</label>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Customer email</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  The invoice can be emailed straight to the customer once it&apos;s generated.
                </p>
              </div>

              <div>
                <label className={labelClass}>Item / description</label>
                <textarea
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  rows={3}
                  placeholder="What is being billed for"
                  required
                  className={inputClass}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Total amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={grossAmount}
                    onChange={(e) => setGrossAmount(e.target.value)}
                    required
                    className={`${inputClass} font-semibold tabular-nums`}
                  />
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    From the quotation. Change it for a discount.
                  </p>
                </div>
                <div>
                  <label className={labelClass}>Advance received (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={total || undefined}
                    value={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.value)}
                    placeholder="0"
                    className={`${inputClass} tabular-nums`}
                  />
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    Leave blank if nothing has been paid yet.
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>

        <details className="group rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <summary className="flex cursor-pointer items-center gap-2 px-5 py-4 text-sm font-semibold text-neutral-700 marker:content-none dark:text-neutral-300">
            <SlidersHorizontal className="h-4 w-4 text-neutral-400" />
            Edit all details
            <span className="ml-auto text-xs font-normal text-neutral-400 group-open:hidden">
              invoice no., dates, address, notes…
            </span>
          </summary>
          <div className="grid gap-4 border-t border-neutral-100 px-5 py-4 dark:border-neutral-800">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Invoice number</label>
                <input
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Quantity</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            </div>

            {/* Only meaningful for a registered seller — and then mandatory,
                since the document goes out headed "Tax Invoice". */}
            {company.gstRegistered && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>GST %</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Place of supply</label>
                  <input
                    value={placeOfSupply}
                    onChange={(e) => setPlaceOfSupply(e.target.value)}
                    placeholder="Delhi (07)"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>HSN/SAC</label>
                  <input
                    value={hsnSac}
                    onChange={(e) => setHsnSac(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Invoice date</label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Due date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Customer address (optional)</label>
              <textarea
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                rows={2}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Notes</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Terms &amp; conditions</label>
              <textarea value={terms} onChange={(e) => setTerms(e.target.value)} rows={2} className={inputClass} />
            </div>
          </div>
        </details>

        <div className="flex items-center gap-2">
          <Button type="submit" loading={pending} disabled={!ready}>
            Generate invoice
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/invoices")}>
            Cancel
          </Button>
          {!ready && (
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Upload a quotation, or fill in the customer and amount
            </span>
          )}
        </div>
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <Card className="border-indigo-100 dark:border-indigo-950">
          <CardHeader>
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Summary</h3>
          </CardHeader>
          <CardBody>
            <dl className="grid grid-cols-2 gap-y-2 text-sm text-neutral-600 dark:text-neutral-400">
              {/* The amount is GST-inclusive, so show what's inside it — the
                  same back-calculation the printed invoice does. */}
              {company.gstRegistered && (
                <>
                  <dt>Sub total</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(breakup.subTotal)}</dd>
                  <dt>CGST ({breakup.cgstPercent}%)</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(breakup.cgstAmount)}</dd>
                  <dt>SGST ({breakup.sgstPercent}%)</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(breakup.sgstAmount)}</dd>
                </>
              )}
              <dt>Total</dt>
              <dd className="text-right tabular-nums">{formatCurrency(total)}</dd>
              <dt>Advance received</dt>
              <dd className="text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                {advance > 0 ? `− ${formatCurrency(advance)}` : "—"}
              </dd>
              <dt className="border-t border-neutral-100 pt-2 font-semibold text-neutral-900 dark:border-neutral-800 dark:text-neutral-100">
                Balance due
              </dt>
              <dd className="border-t border-neutral-100 pt-2 text-right font-semibold tabular-nums text-neutral-900 dark:border-neutral-800 dark:text-neutral-100">
                {formatCurrency(balance)}
              </dd>
            </dl>
            {!company.gstRegistered && (
              <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
                No GST is charged — {company.name} is not GST-registered.
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </form>
  );
}
