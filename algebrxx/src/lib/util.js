const WORDS_MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** Идентификатор вида UUID v4; работает и там, где нет crypto.randomUUID. */
export function uid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let lastTime = 0;
/** Метка времени, строго возрастающая в пределах вкладки: гарантирует порядок сообщений. */
export function nextTime() {
  let t = Date.now();
  if (t <= lastTime) t = lastTime + 1;
  lastTime = t;
  return new Date(t);
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function fmtTime(iso) {
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function fmtDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Заголовок-разделитель между днями: «Сегодня», «Вчера», «12 марта», «12 марта 2025». */
export function fmtDayLabel(iso, now = new Date()) {
  const d = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return 'Сегодня';
  if (sameDay(d, yesterday)) return 'Вчера';
  const day = `${d.getDate()} ${WORDS_MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? day : `${day} ${d.getFullYear()}`;
}

/** Время последнего сообщения в списке чатов. */
export function fmtListTime(iso, now = new Date()) {
  const d = new Date(iso);
  if (sameDay(d, now)) return fmtTime(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return 'Вчера';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return d.getFullYear() === now.getFullYear() ? `${dd}.${mm}` : `${dd}.${mm}.${String(d.getFullYear()).slice(2)}`;
}

/** Строка статуса: «в сети», «был(а) в сети в 14:05», «был(а) в сети вчера». */
export function fmtSeen(iso, online, now = new Date()) {
  if (online) return 'в сети';
  if (!iso) return 'офлайн';
  const d = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `был(а) в сети в ${fmtTime(iso)}`;
  if (sameDay(d, yesterday)) return 'был(а) в сети вчера';
  return `был(а) в сети ${d.getDate()} ${WORDS_MONTHS[d.getMonth()]}`;
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((p) => Array.from(p)[0]).join('');
  return (letters || '?').toUpperCase();
}

export function colorFor(key, palette) {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return palette[h % palette.length];
}

// Ссылки распознаём только с http(s) и «www.»: схема вида javascript:// в сообщении
// из чата не должна становиться кликабельной.
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;

/** Разбивает текст на фрагменты { type: 'text' | 'link', value } — ссылки затем рендерятся как <a>. */
export function linkify(text) {
  const out = [];
  let last = 0;
  const str = String(text);
  for (const m of str.matchAll(URL_RE)) {
    if (m.index > last) out.push({ type: 'text', value: str.slice(last, m.index) });
    const value = m[0].replace(/[.,!?;:]+$/, '');
    out.push({ type: 'link', value, href: /^https?:\/\//i.test(value) ? value : `https://${value}` });
    last = m.index + value.length;
  }
  if (last < str.length) out.push({ type: 'text', value: str.slice(last) });
  return out;
}

/** Текст сообщения для списка чатов и уведомлений. */
export function messagePreview(msg, selfId) {
  if (!msg) return '';
  if (msg.deleted) return 'Сообщение удалено';
  const who = msg.senderId === selfId ? 'Вы: ' : '';
  switch (msg.type) {
    case 'image': return `${who}Фото`;
    case 'voice': return `${who}Голосовое сообщение · ${fmtDuration(msg.meta?.durationMs ?? 0)}`;
    case 'sticker': return `${who}Стикер`;
    default: return `${who}${msg.body}`;
  }
}

export function truncate(str, max) {
  const s = String(str ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function isImageFile(file) {
  return !!file && typeof file.type === 'string' && file.type.startsWith('image/');
}

export function extForImage(file) {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(file?.name || '')?.[1]?.toLowerCase();
  return fromName && fromName !== 'jpeg' ? fromName : 'jpg';
}

export function debounce(fn, ms) {
  let timer;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}
