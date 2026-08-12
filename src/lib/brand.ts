/**
 * The seller identity an invoice is printed with.
 *
 * This used to be a hard-coded table of two Delhi businesses. It is now derived
 * from the owning Company row, so a deployment can bill under any number of
 * identities and a new customer configures theirs in Settings rather than in a
 * source file.
 */

/** The Company columns the invoice document actually reads. */
export interface BrandSource {
  id: string;
  name: string;
  legalName: string | null;
  addressLines: string[];
  gstRegistered: boolean;
  gstin: string | null;
  cin: string | null;
  placeOfSupply: string | null;
  logoDataUri: string | null;
  documentTitle: string;
  invoicePrefix: string;
  invoiceStartNumber: number;
  terms: string | null;
  notes: string | null;
  signatureDataUri: string | null;
  headerColor: string;
  accentColor: string;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankAccountType: string | null;
  bankName: string | null;
  settleOnIssue: boolean;
  settlementLabel: string | null;
}

export interface BrandBank {
  accountName: string;
  accountNumber: string;
  ifsc: string;
  accountType: string;
  bankName: string;
}

/** A flat, serialisable view of the seller — safe to hand to a print component. */
export interface Brand {
  companyId: string;
  /** Legal name printed on the document, falling back to the short name. */
  name: string;
  addressLines: string[];
  gstRegistered: boolean;
  gstin: string | null;
  cin: string | null;
  placeOfSupply: string | null;
  logoDataUri: string | null;
  /** An unregistered seller may not title the document "Tax Invoice". */
  documentTitle: string;
  invoicePrefix: string;
  invoiceStartNumber: number;
  terms: string | null;
  notes: string | null;
  signatureDataUri: string | null;
  headerColor: string;
  accentColor: string;
  /** Null unless an account name has been filled in; the block is then omitted. */
  bank: BrandBank | null;
  settleOnIssue: boolean;
  settlementLabel: string | null;
}

export function brandOf(company: BrandSource): Brand {
  return {
    companyId: company.id,
    name: company.legalName?.trim() || company.name,
    addressLines: company.addressLines,
    // An unregistered seller must not show a tax breakup, whatever else is set.
    gstRegistered: company.gstRegistered,
    gstin: company.gstRegistered ? company.gstin : null,
    cin: company.cin,
    placeOfSupply: company.placeOfSupply,
    logoDataUri: company.logoDataUri,
    documentTitle: company.documentTitle,
    invoicePrefix: company.invoicePrefix,
    invoiceStartNumber: company.invoiceStartNumber,
    terms: company.terms,
    notes: company.notes,
    signatureDataUri: company.signatureDataUri,
    headerColor: company.headerColor,
    accentColor: company.accentColor,
    bank: company.bankAccountName
      ? {
          accountName: company.bankAccountName,
          accountNumber: company.bankAccountNumber ?? "",
          ifsc: company.bankIfsc ?? "",
          accountType: company.bankAccountType ?? "",
          bankName: company.bankName ?? "",
        }
      : null,
    settleOnIssue: company.settleOnIssue,
    settlementLabel: company.settlementLabel,
  };
}

export function formatInvoiceNumber(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(6, "0")}`;
}

/**
 * Next number in this company's own series, continuing from the last one it
 * issued. Falls back to the configured starting number for a company that has
 * never invoiced, so an existing series can be picked up mid-flight.
 */
export function nextInvoiceNumber(
  brand: Pick<Brand, "invoicePrefix" | "invoiceStartNumber">,
  lastNumber: string | null
): string {
  const lastSeq = lastNumber ? parseInt(lastNumber.replace(/\D/g, ""), 10) : NaN;
  const next = Number.isFinite(lastSeq) ? lastSeq + 1 : brand.invoiceStartNumber;
  return formatInvoiceNumber(brand.invoicePrefix, next);
}
