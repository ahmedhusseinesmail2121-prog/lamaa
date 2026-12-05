import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: '0.0.0.0' },
  build: {
    // Libraries change far less often than the app, so keep them in their own cached files.
    rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom', 'react-router-dom'], realtime: ['@microsoft/signalr'], map: ['leaflet', 'react-leaflet'] } } },
  },
});
