import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { envStatus } from "@/lib/env";
import { setupNeeded } from "@/lib/setup";

export const dynamic = "force-dynamic";

export default async function Home() {
  // A fresh deployment has no account to sign in with, so send the first
  // visitor to setup rather than to a login form nobody can get past.
  if (!envStatus().ok) redirect("/setup");
  if (await setupNeeded()) redirect("/setup");

  const session = await auth();
  redirect(session?.user ? "/dashboard" : "/login");
}
