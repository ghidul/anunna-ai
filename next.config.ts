import type { NextConfig } from 'next';

const extraOrigins = (process.env.ANUNNA_DEV_ORIGINS ?? process.env.AIRE_DEV_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  serverExternalPackages: ['playwright-core', 'unpdf', 'mammoth', 'cheerio'],
  allowedDevOrigins: [
    'work-1-yzlfcytcsdhrxdad.prod-runtime.all-hands.dev',
    'work-2-yzlfcytcsdhrxdad.prod-runtime.all-hands.dev',
    ...extraOrigins,
  ],
  experimental: {
    serverActions: { bodySizeLimit: '25mb' },
  },
};

export default nextConfig;
