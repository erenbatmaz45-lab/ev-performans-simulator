import { defineConfig } from 'vitest/config';

// Fizik kodu DOM'a dokunmaz; testler Node ortamında tarayıcı açmadan çalışır.
export default defineConfig({
  // Göreli yollar: derleme hem yerelde hem GitHub Pages alt dizininde (/ev-performans-simulator/) çalışır.
  base: './',
  server: { port: 5173, strictPort: false },
  build: { chunkSizeWarningLimit: 1500 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 120000,
  },
});
