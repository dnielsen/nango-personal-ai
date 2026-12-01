import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Old links from before the rename keep working.
  async redirects() {
    return [{ source: '/projects/:id', destination: '/notes/:id', permanent: true }];
  },
};

export default nextConfig;
