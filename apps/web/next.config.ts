import { join } from 'node:path';
import type { NextConfig } from 'next';

const root = join(import.meta.dirname, '../..');

const config: NextConfig = {
  // The repository's own AGENTS.md is the guide here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Packages are hoisted to the repository root.
  turbopack: { root },
  outputFileTracingRoot: root,
};
export default config;
