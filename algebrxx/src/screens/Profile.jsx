// Профиль: свой — редактирование имени, @username, «о себе», фотографии и личного
// цвета; чужой — просмотр и начало личного диалога.
import { useRef, useState } from 'react';
import { ArrowLeft, Camera, LogOut, MessageSquare, Palette, Trash2 } from 'lucide-react';
import {
  app, navBack, navOpenChat, signOut, startDirect, toast, updateProfile, useSeen,
} from '../store/app';
import { fmtSeen, isImageFile } from '../lib/util';
import { LIMITS, ACCENT_COLORS } from '../lib/config';
import { prepareAvatar } from '../lib/image';
import Avatar from '../components/Avatar';

function OwnProfile() {
  const self = app.useStore((s) => s.self);
  const [form, setForm] = useState(() => ({
    displayName: self.displayName,
    username: self.username,
    about: self.about || '',
    accentColor: self.accentColor || '',
  }));
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const set = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));
  const dirty = form.displayName !== self.displayName
    || form.username !== self.username
    || form.about !== (self.about || '')
    || form.accentColor !== (self.accentColor || '');

  const save = async (e) => {
    e.preventDefault();
    if (busy || !dirty) return;
    setBusy(true);
    try {
      // Ошибки проверки стор показывает уведомлением; поле ввода остаётся как есть.
      await updateProfile(form);
    } finally {
      setBusy(false);
    }
  };

  const changeAvatar = async (files) => {
    const file = files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      toast('Можно выбрать только изображение', 'error');
      return;
    }
    try {
      const { blob } = await prepareAvatar(file);
      await updateProfile({ avatarBlob: blob });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="profile-hero" style={{ '--accent': form.accentColor || undefined }}>
        <button type="button" className="avatar-button" aria-label="Изменить фотографию" onClick={() => fileRef.current?.click()}>
          <Avatar profile={{ ...self, accentColor: form.accentColor || null }} />
          <span className="avatar-button__hint"><Camera size={16} /> Фото</span>
        </button>
        <h2 className="profile-hero__name">{self.displayName}</h2>
        <span className="status-pill status-pill--online">в сети</span>
      </div>

      <form className="card stack" onSubmit={save}>
        <span className="mono-label">Профиль</span>
        <label className="field">
          <span className="field__label">Отображаемое имя</span>
          <input className="input" value={form.displayName} maxLength={LIMITS.displayNameMax} onChange={set('displayName')} />
        </label>
        <label className="field">
          <span className="field__label">Имя пользователя</span>
          <span className="prefix-field">
            <span className="prefix-field__at">@</span>
            <input className="input" value={form.username} maxLength={LIMITS.usernameMax} autoCapitalize="none" spellCheck={false} onChange={set('username')} />
          </span>
        </label>
        <label className="field">
          <span className="field__label">О себе · {form.about.length}/{LIMITS.aboutMax}</span>
          <textarea className="textarea" value={form.about} maxLength={LIMITS.aboutMax} rows={3} placeholder="Откуда вы, чем занимаетесь" onChange={set('about')} />
        </label>
        <div className="field">
          <span className="field__label"><Palette size={14} /> Личный цвет</span>
          <div className="accent-picker" role="radiogroup" aria-label="Личный цвет профиля">
            {ACCENT_COLORS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.accentColor === value}
                title={label}
                aria-label={label}
                className={`accent-picker__swatch${form.accentColor === value ? ' accent-picker__swatch--active' : ''}`}
                style={{ '--swatch': value }}
                onClick={() => setForm((current) => ({ ...current, accentColor: value }))}
              />
            ))}
          </div>
          <span className="hint">Красит ваш аватар, имя в группах и рамку профиля. Видно всем пользователям.</span>
        </div>
        <button type="submit" className="btn btn--primary" disabled={!dirty || busy}>
          {busy ? <span className="spinner" /> : null}
          Сохранить
        </button>
      </form>

      <div className="card card--flush">
        <div className="action-list">
          {self.avatarUrl ? (
            <button type="button" className="action-list__item" onClick={() => updateProfile({ avatarBlob: null })}>
              <Trash2 size={18} /> Убрать фотографию
            </button>
          ) : null}
          <button type="button" className="action-list__item action-list__item--danger" onClick={signOut}>
            <LogOut size={18} /> Выйти
          </button>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          changeAvatar(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

function UserProfile({ profile }) {
  const [busy, setBusy] = useState(false);
  const { online, seenAt } = useSeen(profile);

  const write = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const conversation = await startDirect(profile.id);
      if (conversation) navOpenChat(conversation.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="profile-hero" style={{ '--accent': profile.accentColor || undefined }}>
        <Avatar profile={profile} onBg online={online} />
        <h2 className="profile-hero__name">{profile.displayName}</h2>
        <span className={`profile-hero__status${online ? ' profile-hero__status--online' : ''}`}>{fmtSeen(seenAt, online)}</span>
        <span className="mono-label">@{profile.username}</span>
        {profile.about ? <p className="profile-hero__about">{profile.about}</p> : null}
      </div>
      <div className="card card--flush">
        <button type="button" className="action-list__item" onClick={write} disabled={busy}>
          <MessageSquare size={18} /> Написать сообщение
        </button>
      </div>
    </>
  );
}

export default function Profile({ userId }) {
  const selfId = app.useStore((s) => s.self?.id);
  const profile = app.useStore((s) => (userId === s.self?.id ? s.self : s.profiles[userId]));
  const own = userId === selfId;

  return (
    <>
      <header className="panel-head panel-head--solid">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={navBack}><ArrowLeft size={22} /></button>
        <h1 className="panel-head__title">{own ? 'Мой профиль' : 'Профиль'}</h1>
      </header>
      <div className="panel-scroll screen-enter">
        {profile ? (own ? <OwnProfile key={profile.id} /> : <UserProfile key={profile.id} profile={profile} />) : (
          <div className="empty">
            <h2 className="empty__title">Профиль недоступен</h2>
            <p className="empty__text">Не удалось загрузить данные этого пользователя.</p>
          </div>
        )}
      </div>
    </>
  );
}
