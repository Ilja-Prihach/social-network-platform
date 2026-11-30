import { withIntlayer } from 'next-intlayer/server'; // Add the plugin to the Next.js configuration
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  experimental: {
    externalDir: true,
  },
  async rewrites() {
    const apiUrl = process.env.API_URL?.replace(/\/$/, '');
    return apiUrl ? [{ source: '/api/v1/:path*', destination: `${apiUrl}/api/v1/:path*` }] : [];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'staging-it-incubator.s3.eu-central-1.amazonaws.com',
        pathname: '/**',
      },
    ],
  },
};

export default withIntlayer(nextConfig);
