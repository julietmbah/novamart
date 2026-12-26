import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Separate build and data cache for controlled tests using the new database.
  distDir: process.env.NOVAMART_ISOLATED_LOCAL === "1" ? ".next/isolated-demo" : ".next",

  cacheComponents: true,

  partialPrefetching: true,

  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Narrow CSP: prevent framing, plugins and injected base/form destinations.
          // A full script policy needs a separate PPR/inline-theme compatibility review.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        ],
      },
      ...["/admin/:path*", "/account/:path*", "/auth/:path*", "/reset-password", "/checkout/:path*", "/api/:path*"].map(source => ({
        source,
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      })),
    ];
  },

  // Prevent passwords from appearing in server action logs.
  logging: {
    serverFunctions: false,
    incomingRequests: false,
  },

  // Allow external product photographs.
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;