// Настройки подключения. Ключ Supabase (anon/publishable) вводит сам пользователь
// в интерфейсе; в коде приложения нет ни адреса проекта, ни ключей. Если при
// сборке заданы VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, подключение
// зашито в сборку и интерфейс его не показывает.

import { EMBEDDED_SUPABASE } from './config';

const KEY = 'algebrxx.settings.v1';

export const defaultSettings = Object.freeze({
  mode: EMBEDDED_SUPABASE ? 'supabase' : 'local',
  supabaseUrl: EMBEDDED_SUPABASE?.url ?? '',
  supabaseAnonKey: EMBEDDED_SUPABASE?.key ?? '',
});

/** Подключение вшито в сборку: пользователь не может его увидеть или сменить. */
export const isEmbedded = () => EMBEDDED_SUPABASE !== null;

export function loadSettings() {
  try {
    if (EMBEDDED_SUPABASE) return { ...defaultSettings };
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...defaultSettings, ...raw, mode: raw.mode === 'supabase' ? 'supabase' : 'local' };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(patch) {
  if (EMBEDDED_SUPABASE) return loadSettings();
  const next = { ...loadSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
