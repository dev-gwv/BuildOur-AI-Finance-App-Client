"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { PenLine, Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { DEFAULT_TEMPLATE, PLACEHOLDERS } from "@/lib/emailTemplate";

const fieldClass =
  "mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-neutral-700 dark:bg-neutral-950";
const labelClass = "block text-sm font-medium text-neutral-700 dark:text-neutral-300";
const hintClass = "mt-1 text-xs text-neutral-500 dark:text-neutral-400";

export interface CompanySettings {
  id: string;
  name: string;
  legalName: string | null;
  addressLines: string[];
  gstRegistered: boolean;
  defaultGstPercent: number;
  gstin: string | null;
  cin: string | null;
  placeOfSupply: string | null;
  documentTitle: string;
  invoicePrefix: string;
  invoiceStartNumber: number;
  headerColor: string;
  accentColor: string;
  logoDataUri: string | null;
  signatureDataUri: string | null;
  terms: string | null;
  notes: string | null;
  settleOnIssue: boolean;
  settlementLabel: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankAccountType: string | null;
  bankName: string | null;
  emailSubject: string | null;
  emailBody: string | null;
}

/**
 * Everything that makes an invoice look like this business's invoice. All of
 * it used to be hard-coded in source, which is why the app could only ever
 * belong to one company.
 */
export function CompanySettingsForm({ company }: { company: CompanySettings }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  const [gstRegistered, setGstRegistered] = useState(company.gstRegistered);
  const [settleOnIssue, setSettleOnIssue] = useState(company.settleOnIssue);
  const [emailBody, setEmailBody] = useState(company.emailBody ?? DEFAULT_TEMPLATE.body);

  const [logo, setLogo] = useState<ImageField>({
    file: null,
    preview: company.logoDataUri,
    remove: false,
  });
  const [signature, setSignature] = useState<ImageField>({
    file: null,
    preview: company.signatureDataUri,
    remove: false,
  });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);

    const body = new FormData(e.currentTarget);
    // Checkboxes are absent from FormData when unchecked, so send them
    // explicitly — the server distinguishes "not sent" from "set to false".
    body.set("gstRegistered", String(gstRegistered));
    body.set("settleOnIssue", String(settleOnIssue));

    if (logo.file) body.set("logo", logo.file);
    else body.delete("logo");
    if (logo.remove) body.set("removeLogo", "true");

    if (signature.file) body.set("signature", signature.file);
    else body.delete("signature");
    if (signature.remove) body.set("removeSignature", "true");

    try {
      const res = await fetch(`/api/companies/${company.id}`, { method: "PATCH", body });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error ?? "Couldn't save these settings");
        return;
      }
      toast.success("Settings saved");
      setLogo((s) => ({ ...s, file: null, remove: false }));
      setSignature((s) => ({ ...s, file: null, remove: false }));
      router.refresh();
    } catch {
      toast.error("Network error — please try again");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-6">
      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            Who the invoice is from
          </h2>
        </CardHeader>
        <CardBody className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Short name</label>
              <input name="name" defaultValue={company.name} required className={fieldClass} />
              <p className={hintClass}>Used inside the app.</p>
            </div>
            <div>
              <label className={labelClass}>Registered legal name</label>
              <input
                name="legalName"
                defaultValue={company.legalName ?? ""}
                placeholder={company.name}
                className={fieldClass}
              />
              <p className={hintClass}>Printed on the invoice. Leave blank to use the short name.</p>
            </div>
          </div>

          <div>
            <label className={labelClass}>Address</label>
            <textarea
              name="addressLines"
              rows={3}
              defaultValue={company.addressLines.join("\n")}
              placeholder={"Street\nCity 110001\nIndia"}
              className={fieldClass}
            />
            <p className={hintClass}>One line per line, printed under the business name.</p>
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={gstRegistered}
                onChange={(e) => setGstRegistered(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300"
              />
              This business is GST registered
            </label>
            <p className={hintClass}>
              An unregistered seller must not charge GST, show a GSTIN, or title the document
              &ldquo;Tax Invoice&rdquo;. Turning this off clears those fields.
            </p>
          </div>

          {gstRegistered && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>GSTIN</label>
                <input
                  name="gstin"
                  defaultValue={company.gstin ?? ""}
                  placeholder="07AAAAA0000A1Z5"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Place of supply</label>
                <input
                  name="placeOfSupply"
                  defaultValue={company.placeOfSupply ?? ""}
                  placeholder="Delhi (07)"
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Default GST %</label>
                <input
                  name="defaultGstPercent"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  defaultValue={company.defaultGstPercent}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>CIN (optional)</label>
                <input name="cin" defaultValue={company.cin ?? ""} className={fieldClass} />
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            How the invoice looks
          </h2>
        </CardHeader>
        <CardBody className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Document title</label>
              <input
                name="documentTitle"
                defaultValue={company.documentTitle}
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>Invoice number prefix</label>
              <input
                name="invoicePrefix"
                defaultValue={company.invoicePrefix}
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>Start numbering at</label>
              <input
                name="invoiceStartNumber"
                type="number"
                min="1"
                step="1"
                defaultValue={company.invoiceStartNumber}
                className={fieldClass}
              />
              <p className={hintClass}>Continue an existing series.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField name="headerColor" label="Header colour" value={company.headerColor} />
            <ColorField name="accentColor" label="Accent colour" value={company.accentColor} />
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <ImagePicker
              label="Logo"
              state={logo}
              onChange={setLogo}
              hint="Square works best. Max 500 KB."
            />
            <ImagePicker
              label="Authorised signature"
              state={signature}
              onChange={setSignature}
              hint="A PNG with a transparent background looks best. Max 500 KB."
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            Payment and defaults
          </h2>
        </CardHeader>
        <CardBody className="grid gap-5">
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={settleOnIssue}
                onChange={(e) => setSettleOnIssue(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300"
              />
              Invoices are paid in full the moment they are raised
            </label>
            <p className={hintClass}>
              For financed sales, where the whole amount is disbursed on issue. Leave it off to
              collect the balance in instalments and track them as they arrive.
            </p>
          </div>

          {settleOnIssue && (
            <div>
              <label className={labelClass}>Label for that payment</label>
              <input
                name="settlementLabel"
                defaultValue={company.settlementLabel ?? ""}
                placeholder="e.g. Finance disbursement"
                className={fieldClass}
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Default notes</label>
              <input name="notes" defaultValue={company.notes ?? ""} className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Default terms &amp; conditions</label>
              <textarea
                name="terms"
                rows={3}
                defaultValue={company.terms ?? ""}
                className={fieldClass}
              />
            </div>
          </div>

          <fieldset className="grid gap-4 rounded-lg border border-neutral-200 p-4 sm:grid-cols-2 dark:border-neutral-800">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Bank details
            </legend>
            <p className={`sm:col-span-2 ${hintClass} mt-0`}>
              Printed on the invoice when an account name is filled in. Leave blank to omit the
              block entirely.
            </p>
            <div>
              <label className={labelClass}>Account name</label>
              <input
                name="bankAccountName"
                defaultValue={company.bankAccountName ?? ""}
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>Account number</label>
              <input
                name="bankAccountNumber"
                defaultValue={company.bankAccountNumber ?? ""}
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>IFSC</label>
              <input name="bankIfsc" defaultValue={company.bankIfsc ?? ""} className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Bank name</label>
              <input name="bankName" defaultValue={company.bankName ?? ""} className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Account type</label>
              <input
                name="bankAccountType"
                defaultValue={company.bankAccountType ?? ""}
                placeholder="Current Account"
                className={fieldClass}
              />
            </div>
          </fieldset>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            Covering email
          </h2>
        </CardHeader>
        <CardBody className="grid gap-4">
          <div>
            <label className={labelClass}>Subject</label>
            <input
              name="emailSubject"
              defaultValue={company.emailSubject ?? DEFAULT_TEMPLATE.subject}
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Message</label>
            <textarea
              name="emailBody"
              rows={12}
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              className={`${fieldClass} leading-relaxed`}
            />
            <p className={hintClass}>
              Sent above the invoice summary. It can still be tweaked for one particular email when
              sending.
            </p>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400">
              Click to insert — these fill in automatically for each customer
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p.token}
                  type="button"
                  onClick={() => setEmailBody((v) => `${v}{{${p.token}}}`)}
                  title={`Insert ${p.label}`}
                  className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs text-neutral-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-indigo-950"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </CardBody>
      </Card>

      <div className="sticky bottom-4 flex justify-end">
        <Button type="submit" loading={pending}>
          Save settings
        </Button>
      </div>
    </form>
  );
}

type ImageField = { file: File | null; preview: string | null; remove: boolean };

function ImagePicker({
  label,
  hint,
  state,
  onChange,
}: {
  label: string;
  hint: string;
  state: ImageField;
  onChange: (next: ImageField) => void;
}) {
  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    onChange({ file, preview: URL.createObjectURL(file), remove: false });
  }

  return (
    <div>
      <label className={labelClass}>{label}</label>
      <div className="mt-1 flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-40 items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-white dark:border-neutral-700">
          {state.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- data/blob URI preview
            <img src={state.preview} alt={`${label} preview`} className="max-h-16 w-auto object-contain" />
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-neutral-400">
              <PenLine className="h-3.5 w-3.5" />
              Not set
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800">
            <UploadCloud className="h-4 w-4" />
            {state.preview ? "Replace" : "Upload"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={pick}
            />
          </label>
          {state.preview && (
            <button
              type="button"
              onClick={() => onChange({ file: null, preview: null, remove: true })}
              className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:underline dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          )}
        </div>
      </div>
      <p className={hintClass}>{hint}</p>
    </div>
  );
}

function ColorField({ name, label, value }: { name: string; label: string; value: string }) {
  const [color, setColor] = useState(value);
  return (
    <div>
      <label className={labelClass}>{label}</label>
      <div className="mt-1 flex items-center gap-2">
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded border border-neutral-300 dark:border-neutral-700"
          aria-label={label}
        />
        {/* The text field is what gets submitted, so a value can also be pasted. */}
        <input
          name={name}
          value={color}
          onChange={(e) => setColor(e.target.value)}
          pattern="#[0-9a-fA-F]{6}"
          className={`${fieldClass} mt-0 font-mono`}
        />
      </div>
    </div>
  );
}
