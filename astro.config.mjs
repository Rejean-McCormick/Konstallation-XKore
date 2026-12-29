import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
export default defineConfig({
  integrations: [svelte()],
  build: { inlineStylesheets: 'never' },
  server: { port: 4331, host: '127.0.0.1' },
  vite: { server: { proxy: { '/api': { target: 'http://127.0.0.1:4332', changeOrigin: false } } } },
});
