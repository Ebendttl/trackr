import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: { include: ['tests/*.test.ts'] },
  worker: { format: 'es' },
  build: { rollupOptions: { input: ['index.html', 'runs/index.html', 'method/index.html', 'guide/index.html', '404.html'] } },
  optimizeDeps: { entries: ['index.html'] },
});
