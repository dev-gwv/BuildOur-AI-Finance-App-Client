import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Counts an attempt against a key and says whether it's still within budget.
 *
 * Backed by the database on purpose: serverless instances are short-lived and
 * don't share memory, so an in-process counter resets on every cold start and
 * stops nothing. Anything that reaches an outside system — signing in, minting
 * an upload URL — should go through here.
 */
export async function withinLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  const since = new Date(Date.now() - windowMs);

  const used = await prisma.rateLimit.count({ where: { key, createdAt: { gt: since } } });
  if (used >= limit) return false;

  await prisma.rateLimit.create({ data: { key } });

  // Opportunistic cleanup so the table doesn't grow without bound. Scoped to
  // this key, so it stays a cheap indexed delete rather than a table scan.
  await prisma.rateLimit.deleteMany({ where: { key, createdAt: { lt: since } } });

  return true;
}

/** Forgets a key's attempts, e.g. after a successful sign-in. */
export async function clearLimit(key: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key } });
}
