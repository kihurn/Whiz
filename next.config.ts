import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  allowedDevOrigins: ['ais-dev-u5vzbawye3bgqylc5anzzx-451578130850.asia-east1.run.app', 'ais-pre-u5vzbawye3bgqylc5anzzx-451578130850.asia-east1.run.app', 'localhost', '127.0.0.1'],
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    serverActions: {
      allowedOrigins: [
        'ais-dev-u5vzbawye3bgqylc5anzzx-451578130850.asia-east1.run.app',
        'ais-pre-u5vzbawye3bgqylc5anzzx-451578130850.asia-east1.run.app',
        '*.asia-east1.run.app',
        'localhost:3000',
        '127.0.0.1:3000',
      ],
    },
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
