import { defineConfig } from 'vitest/config';

// Fizik kodu DOM'a dokunmaz; testler Node ortamında tarayıcı açmadan çalışır.
export default defineConfig({
  server: { port: 5173, strictPort: false },
  build: { chunkSizeWarningLimit: 1500 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 120000,
  },
});
