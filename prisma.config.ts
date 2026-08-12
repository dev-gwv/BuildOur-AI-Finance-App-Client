import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Used by the Prisma CLI only — the running app builds its own client from
 * DATABASE_URL in src/lib/prisma.ts.
 *
 * Migrations prefer DIRECT_URL because Supabase's transaction pooler (port
 * 6543) multiplexes connections and cannot run the session-level statements
 * that `migrate deploy` issues. The app itself wants the pooled URL, since
 * serverless functions exhaust direct connections.
 */
const migrationUrl =
  process.env["DIRECT_URL"] ||
  process.env["DATABASE_URL_UNPOOLED"] ||
  process.env["DATABASE_URL"];

// shadowDatabaseUrl is deliberately not set. It only matters for `migrate dev`,
// and pointing it at DIRECT_URL made Prisma refuse every command whenever that
// was also the datasource ("the shadow database appears to be the same as the
// main database") — which is the normal case on a single-connection provider.
// Left unset, Prisma creates and drops a temporary one itself.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: migrationUrl,
  },
});
