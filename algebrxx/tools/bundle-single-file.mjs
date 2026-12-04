// Собирает dist/index.html в один файл: скрипт и стили из dist/assets
// вставляются прямо в разметку, чтобы приложение открывалось с file://
// и упаковывалось в Capacitor без дополнительных файлов.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const indexPath = resolve(dist, 'index.html');
const assetsDir = resolve(dist, 'assets');
let html = readFileSync(indexPath, 'utf8');

const readAsset = (url) => {
  const file = resolve(dist, url.replace(/^\.\//, '').replace(/^\//, ''));
  if (!existsSync(file)) throw new Error(`Не найден ресурс сборки: ${url}`);
  return readFileSync(file, 'utf8');
};

html = html.replace(/<script[^>]*type="module"[^>]*src="([^"]+)"[^>]*>\s*<\/script>/g, (_, src) => {
  const js = readAsset(src).replace(/<\/script>/gi, '<\\/script>');
  return `<script type="module">${js}</script>`;
});
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => {
  const css = readAsset(href).replace(/<\/style>/gi, '<\\/style>');
  return `<style>${css}</style>`;
});

writeFileSync(indexPath, html);

const leftovers = readdirSync(assetsDir);
console.log(`Собран один файл: dist/index.html (${(Buffer.byteLength(html) / 1024).toFixed(0)} КБ)` +
  (leftovers.length ? `, исходные ресурты в dist/assets: ${leftovers.join(', ')}` : ''));
