import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Dos páginas de entrada para el mismo programa (ver portal.html).
  build: { rollupOptions: { input: ['index.html', 'portal.html'] } },
  server: {
    port: 5273,
    proxy: { '/api': 'http://localhost:4100' },
  },
});
