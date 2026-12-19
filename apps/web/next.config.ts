import { join } from 'node:path';
import type { NextConfig } from 'next';

const root = join(import.meta.dirname, '../..');

const config: NextConfig = {
  // Packages are hoisted to the repository root.
  turbopack: { root },
  outputFileTracingRoot: root,
};
export default config;
