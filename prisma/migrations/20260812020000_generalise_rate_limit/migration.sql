-- Generalises the failed-sign-in counter into a shared throttle, so anything
-- that needs rate limiting uses one mechanism rather than growing a table each
-- time. Rows are short-lived by design, so nothing of value is carried over.

ALTER TABLE "LoginAttempt" RENAME TO "RateLimit";
ALTER TABLE "RateLimit" RENAME COLUMN "email" TO "key";
ALTER TABLE "RateLimit" RENAME CONSTRAINT "LoginAttempt_pkey" TO "RateLimit_pkey";

DROP INDEX IF EXISTS "LoginAttempt_email_createdAt_idx";
CREATE INDEX "RateLimit_key_createdAt_idx" ON "RateLimit"("key", "createdAt");

-- Existing rows are unscoped sign-in attempts; give them the new key prefix so
-- an in-flight lockout keeps counting rather than silently resetting.
UPDATE "RateLimit" SET "key" = 'login:' || "key" WHERE "key" NOT LIKE '%:%';
