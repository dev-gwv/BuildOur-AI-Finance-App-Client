-- Makes Company the single tenant root.
--
-- Before this migration the billing identity lived in two places that no
-- customer could change: an InvoiceBrand enum in the database and a hard-coded
-- BRANDS table in src/lib/brands.ts. Invoices had no company link at all, so
-- every signed-in user could read and delete every invoice in the deployment.
--
-- After it, a Company row *is* the billing identity, and an invoice belongs to
-- one. Existing GRATEFUL/MULBERRY invoices are re-pointed at companies carrying
-- the details that used to be hard-coded, so they keep printing identically.

-- 1. Seller identity + invoice defaults move onto Company.
ALTER TABLE "Company"
  ADD COLUMN "legalName"          TEXT,
  ADD COLUMN "addressLines"       TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "gstRegistered"      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "gstin"              TEXT,
  ADD COLUMN "cin"                TEXT,
  ADD COLUMN "placeOfSupply"      TEXT,
  ADD COLUMN "logoDataUri"        TEXT,
  ADD COLUMN "documentTitle"      TEXT NOT NULL DEFAULT 'Invoice',
  ADD COLUMN "invoicePrefix"      TEXT NOT NULL DEFAULT 'INV-',
  ADD COLUMN "invoiceStartNumber" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "terms"              TEXT,
  ADD COLUMN "notes"              TEXT,
  ADD COLUMN "signatureDataUri"   TEXT,
  ADD COLUMN "headerColor"        TEXT NOT NULL DEFAULT '#4f46e5',
  ADD COLUMN "accentColor"        TEXT NOT NULL DEFAULT '#c7d2fe',
  ADD COLUMN "bankAccountName"    TEXT,
  ADD COLUMN "bankAccountNumber"  TEXT,
  ADD COLUMN "bankIfsc"           TEXT,
  ADD COLUMN "bankAccountType"    TEXT,
  ADD COLUMN "bankName"           TEXT,
  ADD COLUMN "settleOnIssue"      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "settlementLabel"    TEXT,
  ADD COLUMN "emailSubject"       TEXT,
  ADD COLUMN "emailBody"          TEXT;

-- 2. Ownership columns, nullable until the backfill below has run.
ALTER TABLE "Invoice"          ADD COLUMN "companyId" TEXT;
ALTER TABLE "ItemCatalogEntry" ADD COLUMN "companyId" TEXT;

-- 3. Carry the old hard-coded brands, the InvoiceSettings singleton and the
--    per-brand email templates onto real Company rows. On a fresh database
--    there is nothing to move and every branch below is skipped.
DO $$
DECLARE
  grateful_id TEXT;
  mulberry_id TEXT;
  catalog_id  TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM "Invoice" WHERE "brand" = 'GRATEFUL') THEN
    -- Reuse the company the operator already created for expenses, if any.
    SELECT "id" INTO grateful_id FROM "Company"
      WHERE "name" ILIKE '%grateful%' ORDER BY "createdAt" LIMIT 1;

    IF grateful_id IS NULL THEN
      grateful_id := gen_random_uuid()::TEXT;
      INSERT INTO "Company" ("id", "name", "defaultGstPercent", "createdAt")
        VALUES (grateful_id, 'Grateful World Ventures', 18, CURRENT_TIMESTAMP);
    END IF;

    UPDATE "Company" SET
      "legalName"          = COALESCE("legalName", 'Grateful World Ventures (OPC) Private Limited'),
      "addressLines"       = CASE WHEN cardinality("addressLines") = 0
                                  THEN ARRAY['Delhi', 'India'] ELSE "addressLines" END,
      "gstRegistered"      = true,
      "gstin"              = COALESCE("gstin", '07AAJCG9243K1Z5'),
      "cin"                = COALESCE("cin", 'U80301DL2022OPC401949'),
      "placeOfSupply"      = COALESCE("placeOfSupply", 'Delhi (07)'),
      "documentTitle"      = 'Tax Invoice',
      "invoiceStartNumber" = 2242,
      "headerColor"        = '#4338ca',
      "accentColor"        = '#c7d2fe',
      "bankAccountName"    = COALESCE("bankAccountName", 'Grateful World Ventures (OPC) Private Limited'),
      "bankAccountNumber"  = COALESCE("bankAccountNumber", '66-360-5600-830'),
      "bankIfsc"           = COALESCE("bankIfsc", 'ICIC0006636'),
      "bankAccountType"    = COALESCE("bankAccountType", 'Current Account'),
      "bankName"           = COALESCE("bankName", 'ICICI Bank'),
      -- A financed sale is disbursed in full the moment the invoice is raised.
      "settleOnIssue"      = true,
      "settlementLabel"    = 'Bajaj Finance disbursement'
    WHERE "id" = grateful_id;

    UPDATE "Invoice" SET "companyId" = grateful_id WHERE "brand" = 'GRATEFUL';
  END IF;

  IF EXISTS (SELECT 1 FROM "Invoice" WHERE "brand" = 'MULBERRY') THEN
    SELECT "id" INTO mulberry_id FROM "Company"
      WHERE "name" ILIKE '%mulberry%' ORDER BY "createdAt" LIMIT 1;

    IF mulberry_id IS NULL THEN
      mulberry_id := gen_random_uuid()::TEXT;
      INSERT INTO "Company" ("id", "name", "defaultGstPercent", "createdAt")
        VALUES (mulberry_id, 'The Mulberry Weddings', 0, CURRENT_TIMESTAMP);
    END IF;

    UPDATE "Company" SET
      "legalName"          = COALESCE("legalName", 'The Mulberry Weddings'),
      "addressLines"       = CASE WHEN cardinality("addressLines") = 0
                                  THEN ARRAY['1st Floor, A 120, Shakarpur, Vikas Marg, Laxmi Nagar',
                                             'Delhi 110092', 'India']
                                  ELSE "addressLines" END,
      -- Not GST-registered: no tax charged, no GSTIN shown, and the document
      -- may not be titled "Tax Invoice".
      "gstRegistered"      = false,
      "documentTitle"      = 'Invoice',
      "invoiceStartNumber" = 1121,
      "headerColor"        = '#5b0d1c',
      "accentColor"        = '#fde68a',
      "settleOnIssue"      = false
    WHERE "id" = mulberry_id;

    UPDATE "Invoice" SET "companyId" = mulberry_id WHERE "brand" = 'MULBERRY';
  END IF;

  -- Any invoice whose brand matched neither branch (impossible today, but the
  -- column had a default) lands on the oldest company rather than blocking the
  -- NOT NULL below.
  UPDATE "Invoice" SET "companyId" = (SELECT "id" FROM "Company" ORDER BY "createdAt" LIMIT 1)
    WHERE "companyId" IS NULL;

  -- The singleton terms/notes/signature applied to every invoice, so give the
  -- same values to every company; each can edit its own from here on.
  UPDATE "Company" c SET
    "terms"            = COALESCE(c."terms", s."terms"),
    "notes"            = COALESCE(c."notes", s."notes"),
    "signatureDataUri" = COALESCE(c."signatureDataUri", s."signatureDataUri")
  FROM "InvoiceSettings" s WHERE s."id" = 'default';

  UPDATE "Company" SET "emailSubject" = t."subject", "emailBody" = t."body"
    FROM "EmailTemplate" t
    WHERE (t."brand" = 'GRATEFUL' AND "Company"."id" = grateful_id)
       OR (t."brand" = 'MULBERRY' AND "Company"."id" = mulberry_id);

  -- The catalog only ever served the financed-sale flow, so it follows that
  -- company; failing that, the oldest one.
  catalog_id := COALESCE(grateful_id, (SELECT "id" FROM "Company" ORDER BY "createdAt" LIMIT 1));
  IF catalog_id IS NOT NULL THEN
    UPDATE "ItemCatalogEntry" SET "companyId" = catalog_id WHERE "companyId" IS NULL;
  ELSE
    -- No companies exist at all, so these rows have nothing to belong to.
    DELETE FROM "ItemCatalogEntry";
  END IF;
END $$;

-- 4. Ownership is now mandatory.
ALTER TABLE "Invoice"          ALTER COLUMN "companyId" SET NOT NULL;
ALTER TABLE "ItemCatalogEntry" ALTER COLUMN "companyId" SET NOT NULL;

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ItemCatalogEntry" ADD CONSTRAINT "ItemCatalogEntry_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. Uniqueness and lookups become per-company.
DROP INDEX IF EXISTS "Invoice_invoiceNumber_key";
DROP INDEX IF EXISTS "Invoice_brand_createdAt_idx";
DROP INDEX IF EXISTS "Invoice_createdAt_idx";
DROP INDEX IF EXISTS "ItemCatalogEntry_amount_key";

CREATE UNIQUE INDEX "Invoice_companyId_invoiceNumber_key" ON "Invoice"("companyId", "invoiceNumber");
CREATE INDEX "Invoice_companyId_createdAt_idx" ON "Invoice"("companyId", "createdAt");
CREATE UNIQUE INDEX "ItemCatalogEntry_companyId_amount_key" ON "ItemCatalogEntry"("companyId", "amount");

-- 6. The old brand machinery has nothing left pointing at it.
ALTER TABLE "Invoice" DROP COLUMN "brand";
DROP TABLE "EmailTemplate";
DROP TABLE "InvoiceSettings";
DROP TYPE "InvoiceBrand";

-- 7. Failed sign-ins, so lockout survives a serverless instance dying.
CREATE TABLE "LoginAttempt" (
    "id"        TEXT NOT NULL,
    "email"     TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LoginAttempt_email_createdAt_idx" ON "LoginAttempt"("email", "createdAt");
