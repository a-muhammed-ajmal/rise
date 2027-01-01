import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./lib/csp";

const nextConfig: NextConfig = {
  experimental: {
    // Client-side Router Cache. Revisiting a module inside the session reuses
    // the cached RSC payload instead of re-running the server render and its
    // queries. 30s was short enough that normal tab-hopping still paid a full
    // round trip each time; the app is single-user and every list also carries
    // a Realtime subscription, so a longer window cannot show another writer's
    // stale data.
    staleTimes: { dynamic: 180, static: 300 },
    // Rewrites barrel imports to deep paths so a `date-fns` or icon import
    // pulls in the handful of modules it actually uses instead of the whole
    // package index. lucide-react and recharts are the two heaviest offenders
    // in this app; date-fns is imported by nearly every page.
    optimizePackageImports: [
      "date-fns",
      "lucide-react",
      "recharts",
      "@base-ui/react",
    ],
  },
  compiler: {
    removeConsole:
      process.env.NODE_ENV === "production"
        ? { exclude: ["error", "warn"] }
        : false,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // For what proxy.ts skips, such as /offline: nothing makes a nonce there.
          // Every other page gets a stricter policy from proxy.ts.
          { key: "Content-Security-Policy", value: contentSecurityPolicy("'unsafe-inline'") },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=(self)",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
