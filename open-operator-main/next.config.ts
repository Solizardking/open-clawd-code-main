import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'pub-9af07bef0b9a404f9d37dd58eb5dd90a.r2.dev',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
