import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return [
      { source: "/", destination: "/map", permanent: false },
      { source: "/heatmaps", destination: "/heatmaps/kill-locations", permanent: false },
      { source: "/matches/:id", destination: "/matches/:id/live-map", permanent: false },
      // the Statistics and Leaderboard tabs were removed on 30 Nov 2026; old links open the Live Map
      { source: "/matches/:id/statistics", destination: "/matches/:id/live-map", permanent: false },
      { source: "/matches/:id/leaderboard", destination: "/matches/:id/live-map", permanent: false },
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
