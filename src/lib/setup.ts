import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * First-run setup is open only while the database has no users at all, and it
 * closes permanently the moment the first admin exists. If SETUP_TOKEN is set,
 * it must also be presented — worth doing when the deployment's URL is known
 * before anyone has signed in.
 */
export async function setupNeeded(): Promise<boolean> {
  const users = await prisma.user.count();
  return users === 0;
}

export function setupTokenValid(supplied: string | null | undefined): boolean {
  const expected = process.env.SETUP_TOKEN;
  if (!expected) return true;
  return typeof supplied === "string" && supplied === expected;
}

export function setupTokenRequired(): boolean {
  return Boolean(process.env.SETUP_TOKEN);
}
