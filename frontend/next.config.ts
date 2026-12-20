import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Room for an event picture (5 MB). Nginx keeps every other address at its own, smaller limit.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
