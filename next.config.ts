import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,

  partialPrefetching: true,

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