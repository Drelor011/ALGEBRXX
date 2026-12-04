// Проверяет, что итоговый HTML действительно самодостаточен: ни одного внешнего
// запроса (сеть, CDN), ключей в разметке и пустых секций.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve(process.argv[2] ?? 'dist/index.html');
if (!existsSync(file)) {
  console.error(`Файл не найден: ${file}`);
  process.exit(1);
}
const html = readFileSync(file, 'utf8');
const problems = [];

const external = [...html.matchAll(/(?:src|href)\s*=\s*"(?!data:|#)([^"]+)"/g)]
  .map((m) => m[1])
  .filter((url) => !/^\s*$/.test(url));
if (external.length) problems.push(`внешние ссылки: ${external.slice(0, 5).join(', ')}`);

// url() разбирается как токен: значение в кавычках читается до закрывающей кавычки,
// чтобы вложенная ссылка внутри SVG-данных (filter='url(%23n)') не считалась внешней.
const cssUrls = [];
for (let i = 0; i < html.length; i += 1) {
  if (!html.startsWith('url(', i)) continue;
  let j = i + 4;
  while (/\s/.test(html[j] ?? '')) j += 1;
  const quote = html[j] === '"' || html[j] === "'" ? html[j] : null;
  if (quote) {
    const end = html.indexOf(quote, j + 1);
    if (end === -1) break;
    cssUrls.push(html.slice(j + 1, end));
    i = end;
  } else {
    const end = html.indexOf(')', j);
    if (end === -1) break;
    cssUrls.push(html.slice(j, end).trim());
    i = end - 1;
  }
}
const remoteCss = cssUrls.filter((url) => !/^data:/.test(url));
if (remoteCss.length) problems.push(`внешние url() в CSS: ${remoteCss.slice(0, 5).join(', ')}`);

if (/<script[^>]*src=/.test(html)) problems.push('остался внешний <script src>');
if (/<link[^>]*rel="stylesheet"/.test(html)) problems.push('осталась внешняя таблица стилей');

// Секретом считается сам ключ (JWT или строка подключения к базе), а не упоминание
// слова service_role в подсказке интерфейса.
const suspicious = html.match(/(service_role["'`\s:]{0,12}eyJ[A-Za-z0-9_-]{10,}|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9|postgres(ql)?:\/\/[^\s"']+)/g);
if (suspicious) problems.push(`подозрительные строки: ${[...new Set(suspicious)].map((s) => s.slice(0, 40)).join(' | ')}`);

if (!/<div id="root"><\/div>/.test(html)) problems.push('нет контейнера #root');
if (!html.includes('<style>') || !html.includes('<script type="module">')) problems.push('стили или скрипт не встроены');

console.log(`Размер: ${(Buffer.byteLength(html) / 1024).toFixed(0)} КБ, url() в стилях: ${cssUrls.length} (внешних: ${remoteCss.length})`);
if (problems.length) {
  console.error(`ПРОВАЛ:\n - ${problems.join('\n - ')}`);
  process.exit(1);
}
console.log('OK: файл самодостаточен, внешних запросов и секретов нет');
