// Создаёт бэкенд по настройкам подключения. Модуль Supabase подгружается
// только когда выбран соответствующий режим.
import { createLocalBackend } from './local';

export async function createBackend(settings) {
  if (settings.mode === 'supabase') {
    const { createSupabaseBackend } = await import('./supabase');
    return createSupabaseBackend(settings);
  }
  return createLocalBackend();
}

/** Проверяет подключение Supabase перед сохранением настроек. */
export async function probeSupabase(settings) {
  const { probe } = await import('./supabase');
  return probe(settings);
}
