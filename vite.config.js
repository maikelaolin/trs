import { defineConfig } from 'vite';

export default defineConfig({
  base: '/yujilu/',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0
  }
});
