import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: { include: ['tests/*.test.ts'] },
  worker: { format: 'es' },
  build: { rollupOptions: { input: ['index.html', 'runs/index.html', 'method/index.html', 'guide/index.html', '404.html'] } },
  // The original Trackr still sits beside this app until v2 replaces it.
  server: { watch: { ignored: ['trackr-apex', 'trackr', 'out'].map((folder) => fileURLToPath(new URL(`${folder}/**`, import.meta.url))) } },
  optimizeDeps: { entries: ['index.html'] },
});
