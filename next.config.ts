import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return [
      { source: "/", destination: "/map", permanent: false },
      { source: "/heatmaps", destination: "/heatmaps/kill-locations", permanent: false },
      { source: "/matches/:id", destination: "/matches/:id/live-map", permanent: false },
    ];
  },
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
