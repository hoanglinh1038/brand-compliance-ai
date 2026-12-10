import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Uploads up to 20 MB (task 6.1). Server Actions accept 1 MB by default.
    serverActions: { bodySizeLimit: "21mb" },
  },
  // lib/ai/rules.ts reads rules/*.json and rubric.md at runtime; ship them with every serverless function.
  outputFileTracingIncludes: {
    "/**": ["./rules/**/*"],
  },
};

export default nextConfig;
