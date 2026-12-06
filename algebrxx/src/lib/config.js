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

/** Фоны аватаров без картинки — только оттенки палитры Grove Street. */
export const AVATAR_COLORS = ['#4D8B43', '#243D27', '#777D43', '#3E5F4A', '#5C6B35', '#35502F'];

/** Цвета имён отправителей в групповых чатах. */
export const NAME_COLORS = ['#9CCF8F', '#D6D98A', '#A9C9B4', '#E2C98F', '#BFD39A', '#C9CF7A'];

export const ONLINE_WINDOW_MS = 15_000;
export const PRESENCE_INTERVAL_MS = 5_000;
export const POLL_INTERVAL_MS = 2_000;
