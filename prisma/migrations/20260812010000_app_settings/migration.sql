-- Deployment-wide credentials, editable from Settings instead of only through
-- environment variables. Environment variables remain the fallback, so an
-- existing deployment keeps working until someone saves a value here.

CREATE TABLE "AppSettings" (
    "id"                 TEXT NOT NULL,

    "smtpHost"           TEXT,
    "smtpPort"           INTEGER,
    "smtpUser"           TEXT,
    -- Encrypted at rest; see src/lib/secrets.ts.
    "smtpPassword"       TEXT,
    "smtpFrom"           TEXT,

    "supabaseUrl"        TEXT,
    -- Encrypted at rest. Bypasses row-level security, so it is never returned
    -- to a browser.
    "supabaseServiceKey" TEXT,
    "storageBucket"      TEXT,

    "updatedAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);
