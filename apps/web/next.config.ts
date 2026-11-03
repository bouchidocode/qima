import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@qima/shared', '@qima/engine', '@qima/db'],
  serverExternalPackages: ['postgres'],
};

export default config;
