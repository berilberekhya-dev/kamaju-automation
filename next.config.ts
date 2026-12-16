import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep pdf-lib out of the bundler's way; it is plain JS and runs on the Node runtime.
  serverExternalPackages: ["pdf-lib"],
};

export default nextConfig;
