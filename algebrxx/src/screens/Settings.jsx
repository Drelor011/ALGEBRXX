// Настройки подключения: локальный режим (данные в браузере) или проект
// Supabase. В клиент попадает только анонимный ключ — секреты сюда вставлять нельзя.
// Если подключение зашито в сборку (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY),
// этот блок не показывается вовсе.
import { useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { app, navBack, signOut, toast } from '../store/app';
import { saveSettings, isEmbedded } from '../lib/settings';
import { probeSupabase } from '../backend';
import { APP_NAME, APP_VERSION, TAGLINE } from '../lib/config';

export default function Settings() {
  const settings = app.useStore((s) => s.settings);
  const status = app.useStore((s) => s.status);
  const [mode, setMode] = useState(settings.mode);
  const [url, setUrl] = useState(settings.supabaseUrl ?? '');
  const [key, setKey] = useState(settings.supabaseAnonKey ?? '');
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(null);

  const draft = () => ({ mode, supabaseUrl: url.trim(), supabaseAnonKey: key.trim() });
  const dirty = mode !== settings.mode || url.trim() !== (settings.supabaseUrl ?? '') || key.trim() !== (settings.supabaseAnonKey ?? '');

  const runProbe = async () => {
    setBusy(true);
    setCheck(null);
    try {
      await probeSupabase(draft());
      setCheck({ ok: true, text: 'Подключение работает, таблицы на месте' });
    } catch (err) {
      setCheck({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (mode === 'supabase') {
      setBusy(true);
      try {
        await probeSupabase(draft());
      } catch (err) {
        toast(`Не удалось подключиться: ${err.message}`, 'error');
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    // Смена хранилища означает и смену аккаунта: текущая сессия завершается.
    if (status === 'authenticated') {
      try {
        await signOut();
      } catch (err) {
        toast(err.message, 'error');
      }
    }
    saveSettings(draft());
    window.location.reload();
  };

  return (
    <>
      <header className="panel-head panel-head--solid">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={navBack}><ArrowLeft size={22} /></button>
        <h1 className="panel-head__title">Настройки</h1>
      </header>

      <div className="panel-scroll screen-enter">
        {isEmbedded() ? null : (
          <section className="card stack">
            <span className="mono-label">Подключение</span>
            <div className="segmented" role="tablist" aria-label="Режим хранения данных">
              <button type="button" role="tab" className="segmented__item" aria-selected={mode === 'local'} aria-pressed={mode === 'local'} onClick={() => setMode('local')}>Локально</button>
              <button type="button" role="tab" className="segmented__item" aria-selected={mode === 'supabase'} aria-pressed={mode === 'supabase'} onClick={() => setMode('supabase')}>Supabase</button>
            </div>

            {mode === 'local' ? (
              <p className="hint">
                Аккаунты, чаты и вложения хранятся в этом браузере (IndexedDB) и никуда не отправляются. Вкладки одного браузера синхронизируются между собой. Подходит для личного использования и проверки приложения.
              </p>
            ) : (
              <>
                <p className="hint">
                  Общий сервер для всех пользователей: аккаунты, сообщения и файлы хранятся в вашем проекте Supabase, доступ разграничивают политики на уровне строк (supabase/schema.sql).
                </p>
                <label className="field">
                  <span className="field__label">Адрес проекта</span>
                  <input className="input input--mono" value={url} placeholder="https://xxxx.supabase.co" autoCapitalize="none" spellCheck={false} onChange={(e) => setUrl(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">Анонимный ключ (anon / publishable key)</span>
                  <textarea className="textarea textarea--mono" value={key} rows={3} placeholder="eyJhbGciOi..." spellCheck={false} onChange={(e) => setKey(e.target.value)} />
                </label>
                <p className="hint row-hint">
                  <ShieldCheck size={16} />
                  <span>Анонимный ключ рассчитан на публикацию и безопасен в клиенте. Ключ service_role, пароли от базы и другие секреты в приложение вставлять нельзя.</span>
                </p>
                <div className="row">
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={runProbe}>Проверить подключение</button>
                  <button type="button" className="btn btn--primary" disabled={busy || !dirty} onClick={save}>
                    {busy ? <span className="spinner" /> : null}
                    Сохранить и перезапустить
                  </button>
                </div>
                {check ? <p className={check.ok ? 'hint accent' : 'error-text'}>{check.text}</p> : null}
              </>
            )}
            {mode === 'local' && dirty ? (
              <button type="button" className="btn btn--primary" onClick={save}>Сохранить и перезапустить</button>
            ) : null}
          </section>
        )}

        <section className="card stack">
          <span className="mono-label">О приложении</span>
          <h2 className="display settings__name">{APP_NAME}</h2>
          <p className="hint">{TAGLINE} Версия {APP_VERSION}. Сообщения, группы, фотографии, голосовые, стикеры и реакции.</p>
          <p className="hint">
            Сейчас данные хранятся {settings.mode === 'supabase' ? 'в проекте Supabase' : 'локально в этом браузере'}. Пароли в локальном режиме хранятся в виде хэша (PBKDF2), секреты в код приложения не встроены.
          </p>
        </section>
      </div>
    </>
  );
}
