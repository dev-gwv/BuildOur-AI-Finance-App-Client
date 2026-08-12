import type { NextConfig } from "next";

/**
 * Applied to every response. These are cheap and catch whole classes of
 * problem, which matters here because there is no proxy layer to put them in.
 */
/**
 * Content Security Policy.
 *
 * ponytail: static policy, so `script-src` needs 'unsafe-inline' — Next.js
 * emits inline bootstrap scripts and the nonce-based alternative requires a
 * proxy.ts plus dynamic rendering on every page, which this app deliberately
 * doesn't have. That weakens the anti-XSS half of CSP, but the rest still
 * pays: scripts can't be loaded from another origin, data can't be posted or
 * fetched to one, the page can't be framed, and <base> can't be hijacked.
 * Upgrade path: add proxy.ts with per-request nonces per the Next.js CSP guide.
 *
 * connect-src allows Supabase so the browser can PUT large uploads straight to
 * storage. A Supabase instance on a custom domain must be added here.
 */
function contentSecurityPolicy(isDev: boolean): string {
  return [
    "default-src 'self'",
    // 'unsafe-eval' is React's dev-only debugging requirement, never shipped.
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // data: for the logo and signature, which are inlined into the invoice;
    // blob: for local previews before upload.
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://*.supabase.co${isDev ? " ws: http://localhost:*" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    // Stops a script injecting a form that posts your data somewhere else.
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

const securityHeaders = [
  // Supersedes X-Frame-Options in modern browsers; both are sent because
  // frame-ancestors is ignored by some older ones.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nothing here uses a camera, microphone or location.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  // Vercel terminates TLS, so HSTS is safe to assert.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  // Don't advertise the framework version.
  poweredByHeader: false,

  async headers() {
    const isDev = process.env.NODE_ENV === "development";
    return [
      {
        source: "/:path*",
        headers: [
          ...securityHeaders,
          { key: "Content-Security-Policy", value: contentSecurityPolicy(isDev) },
        ],
      },
    ];
  },
};

export default nextConfig;
