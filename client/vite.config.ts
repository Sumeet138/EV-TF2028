import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // The API server; set API_PROXY when it runs on another port (macOS AirPlay often holds 5000).
      '/api': process.env.API_PROXY ?? 'http://localhost:5000',
    },
  },
});
