import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// На выходе нужен один самодостаточный файл: все ресурсы (шрифты, стили, скрипт)
// инлайнятся утилитой tools/bundle-single-file.mjs, поэтому порог инлайна поднят.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2019',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 6000,
    modulePreload: false,
    // Динамический импорт бэкенда Supabase не должен выноситься в отдельный файл.
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
