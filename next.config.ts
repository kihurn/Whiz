import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  allowedDevOrigins: ['ais-dev-u5vzbawye3bgqylc5anzzx-451578130850.asia-east1.run.app', 'ais-pre-u5vzbawye3bgqylc5anzzx-451578130850.asia-east1.run.app', 'localhost', '127.0.0.1'],
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    serverActions: {
      bodySizeLimit: '4mb', // a pasted study pack; Vercel takes 4.5 MB at most
    },
  },
  // No other site may show Whiz in a frame and lead taps to its buttons.
  headers: async () => [{ source: '/:path*', headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }] }],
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
