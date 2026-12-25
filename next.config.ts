import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emits a self-contained server for the Docker image.
  output: "standalone",
  // Stops `next dev` writing AI assistant instruction files into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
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
