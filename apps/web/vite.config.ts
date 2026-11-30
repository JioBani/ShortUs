import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { mockApi } from './dev/mock-api';

export default defineConfig(({ command, mode, isPreview }) => {
  const mock = command === 'serve' && !isPreview && mode === 'mock';
  const host = '127.0.0.1';
  const port = Number(process.env.WEB_PORT ?? 4311);
  const proxy = { '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:4310' };

  return {
    plugins: [react(), ...(mock ? [mockApi(new URL('../../design/openapi.yaml', import.meta.url))] : [])],
    define: { __MOCK_API__: JSON.stringify(mock) },
    server: { host, port, strictPort: true, proxy: mock ? undefined : proxy },
    preview: { host, port, strictPort: true, proxy },
  };
});
