/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Enable experimental features for better serverless performance
  experimental: {
    serverComponentsExternalPackages: [],
  },
  // Optimize for Vercel deployment
  output: 'standalone',
  // Increase serverless function timeout for demo mode
  serverRuntimeConfig: {
    maxDuration: 60,
  },
};

module.exports = nextConfig;
