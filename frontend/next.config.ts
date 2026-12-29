import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Room for an event picture (5 MB). Nginx keeps every other address at its own, smaller limit.
  // The image upload route (up to 12 MiB) passes through the sign-in proxy, which keeps only its first
  // 10 MB of a body unless told otherwise.
  experimental: { serverActions: { bodySizeLimit: "6mb" }, proxyClientMaxBodySize: "13mb" },
};

export default nextConfig;
