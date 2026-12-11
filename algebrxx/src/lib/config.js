export const APP_NAME = 'ALGEBRXX';
export const APP_VERSION = '1.0.0';
export const TAGLINE = 'Grove Street. Home.';

// Адрес и анонимный ключ можно вшить в сборку переменными окружения
// VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (например, на Vercel). Тогда
// подключение настраивается заранее, а экран ввода адреса и ключа скрывается.
const ENV_URL = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const ENV_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
export const EMBEDDED_SUPABASE = ENV_URL && ENV_KEY ? { url: ENV_URL, key: ENV_KEY } : null;

export const LIMITS = {
  messageLength: 4000,
  usernameMin: 3,
  usernameMax: 24,
  passwordMin: 6,
  passwordMax: 128,
  displayNameMax: 32,
  aboutMax: 160,
  groupTitleMax: 40,
  groupMembersMax: 50,
  imageMaxSide: 1600,
  imageQuality: 0.82,
  imageMaxBytes: 15 * 1024 * 1024,
  voiceMaxMs: 5 * 60 * 1000,
  messagesPage: 50,
  searchResults: 30,
};

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,24}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Палитра личного цвета профиля: чёрная гамма с изумрудными и дикими вставками. */
export const ACCENT_COLORS = [
  { value: '#005e2e', label: 'Изумруд' },
  { value: '#000000', label: 'Чёрный' },
  { value: '#00a85c', label: 'Мята' },
  { value: '#0b3d24', label: 'Хвойный' },
  { value: '#7fd44f', label: 'Лайм' },
  { value: '#33691e', label: 'Оливково-зелёный' },
  { value: '#00bcd4', label: 'Циан' },
  { value: '#5c6bc0', label: 'Индиго' },
  { value: '#c2185b', label: 'Малина' },
  { value: '#e65100', label: 'Мандарин' },
  { value: '#f9a825', label: 'Янтарь' },
  { value: '#7d9187', label: 'Графит' },
];

/** Фоны аватаров без картинки — чёрная гамма с изумрудным отливом. */
export const AVATAR_COLORS = ACCENT_COLORS.map((c) => c.value);

/** Цвета имён отправителей в групповых чатах (без чёрного). */
export const NAME_COLORS = ['#00a85c', '#7fd44f', '#4fc38f', '#e2c98f', '#8fd98f', '#5ee0a0'];

export const ONLINE_WINDOW_MS = 15_000;
export const PRESENCE_INTERVAL_MS = 5_000;
export const POLL_INTERVAL_MS = 2_000;
