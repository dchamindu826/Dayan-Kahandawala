import type { NextConfig } from "next";

const prod = process.env.NODE_ENV === "production";
const https = process.env.NEXT_PUBLIC_PROTOCOL !== "http" && Boolean(process.env.NEXT_PUBLIC_ROOT_DOMAIN);

/**
 * Content Security Policy: only our own scripts, styles, images and connections.
 * ('unsafe-inline' is needed by Next.js for its inline bootstrap scripts.)
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${prod ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "media-src 'self'",
  // The costume studio's Facebook page shown on the public website
  "frame-src https://www.facebook.com",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/**
 * Extra addresses allowed to submit forms and sync, for when a proxy reports a different host
 * than the browser sees. GitHub Codespaces: added automatically for this codespace only.
 * Anything else: ALLOWED_ORIGINS=host1,host2 in .env (before building).
 */
const allowedOrigins = [
  // Codespaces forwards the public name in X-Forwarded-Host and rewrites Origin to localhost:3000
  ...(process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
    ? [`${process.env.CODESPACE_NAME}-3000.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`, "localhost:3000"]
    : []),
  ...(process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
];

const nextConfig: NextConfig = {
  // Read by the middleware's cross-site check (baked in at build time)
  env: { ALLOWED_ORIGINS_LIST: allowedOrigins.join(",") },
  experimental: { serverActions: { allowedOrigins } },
  // Small self-contained server bundle for deployment (see Dockerfile)
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Camera is allowed for phone scanning / photos in the stock hub
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      },
      // The systems stay out of search engines; only the public website ("/") is indexed
      { source: "/:path+", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
