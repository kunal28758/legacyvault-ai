import type { NextConfig } from "next";

/**
 * Next.js configuration.
 *
 * Security headers (task T024, constitution XI/XXI, FR-Q015) are set here for
 * every response; the per-request CSP nonce is injected by `proxy.ts` (T192)
 * because it must vary per request and cannot be a static header.
 */
const isProduction = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera and microphone are scoped to same-origin (`self`) for in-browser
  // Video Legacy recording and AI Copilot voice dictation.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(), payment=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: [
      "@base-ui/react",
      "framer-motion",
      "lucide-react",
      "@tanstack/react-query",
    ],
  },
  serverExternalPackages: ["@react-pdf/renderer"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Defence in depth: the API layer also sets this on every response.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
      // The access and advisor portals send no Referer at all, not even their origin.
      { source: "/access", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      { source: "/advisor", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  logging: {
    // Development only: never print a request whose query could carry a
    // secret (legacy `?t=` access links, codes). Production is unaffected.
    incomingRequests: { ignore: [/[?&](t|token|code|access_token)=/i] },
  },
};

export default nextConfig;
