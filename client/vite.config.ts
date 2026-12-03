import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5190, strictPort: true,
    host: true, // reachable from other devices on the same network (for invites)
    proxy: {
      '/socket.io': { target: 'http://127.0.0.1:3001', ws: true },
      '/api': { target: 'http://127.0.0.1:3001' },
    },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 2000 },
});
