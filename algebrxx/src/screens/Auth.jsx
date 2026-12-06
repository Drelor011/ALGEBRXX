// Вход и регистрация. В локальном режиме хватает имени пользователя и пароля;
// для Supabase дополнительно нужен email (подтверждение приходит письмом).
import { useState } from 'react';
import { app, signIn, signUp, navPush } from '../store/app';
import { APP_VERSION, LIMITS } from '../lib/config';
import { isEmbedded } from '../lib/settings';
import StreetSign from '../components/StreetSign';

export default function Auth() {
  const settings = app.useStore((s) => s.settings);
  const [tab, setTab] = useState('login');
  const [form, setForm] = useState({ displayName: '', username: '', email: '', password: '', password2: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');

  const supabase = settings.mode === 'supabase';
  const register = tab === 'register';
  const set = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));

  const switchTab = (next) => {
    setTab(next);
    setError('');
    setSentTo('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (register && form.password !== form.password2) {
      setError('Пароли не совпадают');
      return;
    }
    setBusy(true);
    try {
      if (register) {
        const result = await signUp({
          displayName: form.displayName,
          username: form.username,
          email: form.email,
          password: form.password,
        });
        if (result.needsEmailConfirmation) setSentTo(form.email.trim().toLowerCase());
      } else {
        await signIn({ identifier: supabase ? form.email : form.username, password: form.password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth__brand">
        <StreetSign className="street-sign" />
        <h1 className="auth__wordmark">ALGEBR<em>XX</em></h1>
        <p className="auth__tagline">Grove Street. Home. Независимый мессенджер для своих — без лишнего шума.</p>
      </div>

      <div className="auth__form">
        {sentTo ? (
          <div className="auth__card">
            <h2 className="auth__title">Проверьте почту</h2>
            <p className="muted">Мы отправили письмо со ссылкой для подтверждения на <b>{sentTo}</b>. Перейдите по ней и затем войдите.</p>
            <button type="button" className="btn btn--primary btn--block" onClick={() => switchTab('login')}>Перейти ко входу</button>
          </div>
        ) : (
          <form className="auth__card" onSubmit={submit} noValidate>
            <div className="segmented" role="tablist" aria-label="Вход или регистрация">
              <button type="button" role="tab" className="segmented__item" aria-selected={tab === 'login'} aria-pressed={tab === 'login'} onClick={() => switchTab('login')}>Вход</button>
              <button type="button" role="tab" className="segmented__item" aria-selected={register} aria-pressed={register} onClick={() => switchTab('register')}>Регистрация</button>
            </div>

            <h2 className="auth__title">{register ? 'Новый на районе?' : 'С возвращением'}</h2>

            {register ? (
              <label className="field">
                <span className="field__label">Отображаемое имя</span>
                <input className="input" value={form.displayName} maxLength={LIMITS.displayNameMax} placeholder="Например: Carl Johnson" autoComplete="name" onChange={set('displayName')} />
              </label>
            ) : null}

            <label className="field">
              <span className="field__label">Имя пользователя</span>
              <span className="prefix-field">
                <span className="prefix-field__at">@</span>
                <input
                  className="input"
                  value={form.username}
                  maxLength={LIMITS.usernameMax}
                  placeholder="cj_grove"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={set('username')}
                />
              </span>
              <span className="hint">От 3 до 24 символов: латиница, цифры и «_». По нему вас находят другие пользователи.</span>
            </label>

            {supabase ? (
              <label className="field">
                <span className="field__label">Email</span>
                <input
                  className="input"
                  type="email"
                  value={form.email}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={set('email')}
                />
              </label>
            ) : null}

            <label className="field">
              <span className="field__label">Пароль</span>
              <input
                className="input"
                type="password"
                value={form.password}
                placeholder={`Минимум ${LIMITS.passwordMin} символов`}
                autoComplete={register ? 'new-password' : 'current-password'}
                onChange={set('password')}
              />
            </label>

            {register ? (
              <label className="field">
                <span className="field__label">Пароль ещё раз</span>
                <input className="input" type="password" value={form.password2} autoComplete="new-password" onChange={set('password2')} />
              </label>
            ) : null}

            {error ? <p className="error-text" role="alert">{error}</p> : null}

            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              {register ? 'Создать аккаунт' : 'Войти'}
            </button>

            <p className="auth__notice">
              {supabase
                ? isEmbedded()
                  ? 'Вход в аккаунт мессенджера. Данные хранятся на сервере.'
                  : 'Данные хранятся в вашем проекте Supabase. Адрес и ключ можно изменить в настройках.'
                : 'Локальный режим: аккаунты и сообщения хранятся только в этом браузере.'}
              {isEmbedded() ? null : (
                <>
                  {' '}
                  <button type="button" className="btn btn--text btn--sm" onClick={() => navPush({ name: 'settings' })}>
                    Настройки подключения
                  </button>
                </>
              )}
            </p>
          </form>
        )}
        <p className="auth__version mono-label">ALGEBRXX {APP_VERSION}</p>
      </div>
    </div>
  );
}
