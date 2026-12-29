import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080';
const managementTarget = process.env.VITE_MANAGEMENT_PROXY_TARGET ?? 'http://localhost:8081';

/**
 * The dev and preview proxies forward requests to the backend server-to-server. Removing the
 * browser `Origin` header avoids CORS allow-list constraints, so the UI works on any local port
 * (for example, when 5173 is already in use) while still sending bearer tokens.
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
      '/actuator': { target: managementTarget, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': apiProxy,
      '/actuator': { target: managementTarget, changeOrigin: true },
    },
  },
});
