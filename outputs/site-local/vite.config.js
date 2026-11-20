import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    target: 'es2022', // await de premier niveau dans les modules de scène
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        v2: resolve(import.meta.dirname, 'version-2.html'),
        precedente: resolve(import.meta.dirname, 'version-precedente.html'),
        studio: resolve(import.meta.dirname, 'maison-studio.html'),
      },
    },
  },
});
