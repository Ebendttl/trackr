import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  // The original Trackr still sits beside this app until v2 replaces it.
  server: { watch: { ignored: ['trackr-apex', 'trackr', 'out'].map((folder) => fileURLToPath(new URL(`${folder}/**`, import.meta.url))) } },
  optimizeDeps: { entries: ['index.html'] },
});
