import type { NextConfig } from "next";

/**
 * Baseline security headers for every response (audit hardening notes):
 * no framing by other sites (clickjacking), no MIME sniffing, no full URLs leaked to other sites,
 * no camera/mic/location. Badges are embedded with <img>, which framing rules don't affect.
 */
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  // No form-action here: the checkout redirects the browser to Dodo's domain after the claim form posts.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Embedded Postgres (local dev) ships WASM + data files; load it from node_modules at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
