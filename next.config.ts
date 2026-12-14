import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Agent SDK spawns Claude Code as a subprocess: load it from node_modules, don't bundle it.
  serverExternalPackages: ['@anthropic-ai/claude-agent-sdk'],
  experimental: {
    // proxy.ts buffers request bodies; the default 10 MB would silently cut off messages with images
    // (up to 5 × ~7 MB of base64, see app/api/threads/[id]/send). Keep this above that route's own limit.
    proxyClientMaxBodySize: '40mb',
  },
};

export default nextConfig;
