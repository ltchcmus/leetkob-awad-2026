import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Production: static assets under /ui/, API calls are same-origin relative (/v1, /version, /demo).
 * Dev: the proxy forwards ONLY these three path prefixes to one operator-approved HTTPS base
 * (LEETKOB_API_BASE, default https://lethanhcong.click). TLS validation stays ON (secure: true).
 */
const DEFAULT_BASE = 'https://lethanhcong.click';

function approvedTarget(raw: string | undefined): string {
  const value = (raw ?? DEFAULT_BASE).trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`LEETKOB_API_BASE is not a valid URL: ${value}`);
  }
  if (url.protocol !== 'https:') {
    throw new Error('LEETKOB_API_BASE must be an https:// origin (TLS validation is mandatory).');
  }
  return url.origin;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'LEETKOB_');
  const target = approvedTarget(env.LEETKOB_API_BASE);
  const proxy = { target, changeOrigin: true, secure: true } as const;
  return {
    base: '/ui/',
    plugins: [react()],
    build: {
      outDir: 'dist',
      sourcemap: false,
      assetsInlineLimit: 0,
      target: 'es2022',
    },
    server: {
      port: 5173,
      proxy: { '/v1': proxy, '/version': proxy, '/demo': proxy },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.{ts,tsx}'],
      globals: false,
    },
  };
});
