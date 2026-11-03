import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@qima/shared', '@qima/engine', '@qima/db'],
  serverExternalPackages: ['postgres'],
  // The monorepo root (a stray lockfile higher up would otherwise be picked).
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
};

export default config;
