import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = 'http://localhost:3000';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': API, '/uploads': API, '/webhooks': API },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
