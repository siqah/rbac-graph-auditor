import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080';

/**
 * The dev/preview proxy talks to the backend server-to-server. Stripping the browser `Origin`
 * header keeps the backend's CORS allow-list out of the picture, so the UI works on any local
 * port (for example when 5173 is already taken) while still sending bearer tokens.
 */
const apiProxy: ProxyOptions = {
  target: apiTarget,
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': apiProxy,
      '/actuator': { target: apiTarget, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': apiProxy,
      '/actuator': { target: apiTarget, changeOrigin: true },
    },
  },
});
