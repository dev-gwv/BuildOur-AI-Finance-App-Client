import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { clearLimit, withinLimit } from "@/lib/rateLimit";

/** Work factor for new hashes. Raise it, don't lower it. */
export const BCRYPT_ROUNDS = 12;

const MAX_FAILED_ATTEMPTS = 8;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Compared against when no account matches, so a wrong email and a wrong
 * password cost the same time. Without this, response latency alone tells an
 * attacker which addresses are real. Computed on first miss rather than at
 * import, so it isn't paid on every cold start.
 */
let equaliserHash: string | null = null;
async function timingEqualiser(): Promise<string> {
  equaliserHash ??= await bcrypt.hash("no-such-account", BCRYPT_ROUNDS);
  return equaliserHash;
}

const loginKey = (email: string) => `login:${email}`;

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    strategy: "jwt",
    // Finance data: a forgotten open tab shouldn't stay signed in for a month.
    maxAge: 24 * 60 * 60,
  },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        const email = String(credentials?.email ?? "").trim().toLowerCase();
        const password = String(credentials?.password ?? "");
        if (!email || !password) return null;

        // Repeated failures lock the address out for a while. Counted before
        // the password check so a locked-out address costs an attacker a
        // request without costing us a bcrypt comparison.
        if (!(await withinLimit(loginKey(email), MAX_FAILED_ATTEMPTS, LOCKOUT_WINDOW_MS))) {
          return null;
        }

        const user = await prisma.user.findUnique({ where: { email } });
        const valid = await bcrypt.compare(password, user?.passwordHash ?? (await timingEqualiser()));

        if (!user || !valid) return null;

        await clearLimit(loginKey(email));

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = (user as { role: string }).role;
        return token;
      }

      // Re-read on every request rather than trusting what was stamped at
      // sign-in. Without this, demoting an admin or deleting an account has no
      // effect until their token happens to expire.
      // ponytail: one query per request; add a short TTL on the token if the
      // read ever shows up in latency.
      if (token.id) {
        const fresh = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, name: true },
        });
        // Account is gone — drop the session instead of honouring the token.
        if (!fresh) return null;
        token.role = fresh.role;
        token.name = fresh.name;
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
      }
      return session;
    },
  },
});
