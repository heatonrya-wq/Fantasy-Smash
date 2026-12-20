import { join } from 'node:path';
import type { NextConfig } from 'next';

const root = join(import.meta.dirname, '../..');

// No other site may show this one in a frame, where it could trick an admin into clicking something.
const securityHeaders = {
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin', // YouTube's player needs to know the site
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: Object.entries(securityHeaders).map(([key, value]) => ({ key, value })) }],
  // The repository's own AGENTS.md is the guide here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Packages are hoisted to the repository root.
  turbopack: { root },
  outputFileTracingRoot: root,
  // The Docker image carries only the files the server needs.
  output: process.env.STANDALONE ? 'standalone' : undefined,
};
export default config;
