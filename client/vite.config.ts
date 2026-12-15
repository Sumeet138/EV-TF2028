import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // The API server (5050, since macOS AirPlay holds 5000); set API_PROXY when it runs elsewhere.
      '/api': process.env.API_PROXY ?? 'http://localhost:5050',
    },
  },
});
