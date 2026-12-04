// Настройки подключения. Ключ Supabase (anon/publishable) вводит сам пользователь
// в интерфейсе; в коде приложения нет ни адреса проекта, ни ключей.

const KEY = 'algebrxx.settings.v1';

export const defaultSettings = Object.freeze({
  mode: 'local',
  supabaseUrl: '',
  supabaseAnonKey: '',
});

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...defaultSettings, ...raw, mode: raw.mode === 'supabase' ? 'supabase' : 'local' };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
