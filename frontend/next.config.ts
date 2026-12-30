import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  async rewrites() {
    const backend = (process.env.ASTRAL_BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
    return [{ source: '/api/tracker/:path*', destination: `${backend}/api/tracker/:path*/` }];
  },
  images: {
    remotePatterns: [],
    unoptimized: true,
  },
};

export default nextConfig;
