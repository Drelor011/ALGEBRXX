// Общие правила проверки ввода. Действуют в обоих бэкендах, чтобы экраны
// получали одинаковые понятные ошибки до обращения к данным.
import { LIMITS, USERNAME_RE, EMAIL_RE, ACCENT_COLORS } from '../lib/config';
import { MESSAGE_TYPES } from './types';

export function validateUsername(username) {
  const value = String(username ?? '').trim();
  if (!USERNAME_RE.test(value)) throw new Error('Имя пользователя: 3–24 символа, латиница, цифры и «_»');
  return value.toLowerCase();
}

export function validateDisplayName(name) {
  const value = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!value) throw new Error('Введите отображаемое имя');
  if (value.length > LIMITS.displayNameMax) throw new Error(`Имя длиннее ${LIMITS.displayNameMax} символов`);
  return value;
}

export function validatePassword(password) {
  const value = String(password ?? '');
  if (value.length < LIMITS.passwordMin) throw new Error(`Пароль: минимум ${LIMITS.passwordMin} символов`);
  if (value.length > LIMITS.passwordMax) throw new Error(`Пароль длиннее ${LIMITS.passwordMax} символов`);
  return value;
}

export function validateEmail(email) {
  const value = String(email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(value)) throw new Error('Введите корректный email');
  return value;
}

export function validateAbout(about) {
  const value = String(about ?? '').replace(/\s+/g, ' ').trim();
  if (value.length > LIMITS.aboutMax) throw new Error(`О себе: не больше ${LIMITS.aboutMax} символов`);
  return value;
}

/** Личный цвет профиля: только hex-значение из разрешённой палитры. */
export function validateAccentColor(color) {
  const value = String(color ?? '').trim().toLowerCase();
  if (!ACCENT_COLORS.some((c) => c.value === value)) throw new Error('Недопустимый цвет профиля');
  return value;
}

export function validateGroupTitle(title) {
  const value = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (!value) throw new Error('Введите название группы');
  if (value.length > LIMITS.groupTitleMax) throw new Error(`Название длиннее ${LIMITS.groupTitleMax} символов`);
  return value;
}

/** Приводит полезную нагрузку сообщения к нормальному виду или бросает ошибку. */
export function validateMessagePayload(payload) {
  if (!MESSAGE_TYPES.includes(payload.type)) throw new Error('Неизвестный тип сообщения');
  const body = String(payload.body ?? '').trim();
  if (payload.type === 'text') {
    if (!body) throw new Error('Пустое сообщение');
    if (body.length > LIMITS.messageLength) throw new Error(`Сообщение длиннее ${LIMITS.messageLength} символов`);
  }
  if (payload.type === 'sticker' && !payload.stickerId) throw new Error('Не выбран стикер');
  if ((payload.type === 'image' || payload.type === 'voice') && !payload.blob) throw new Error('Не вложен файл');
  return { ...payload, body };
}

export function validateReaction(emoji) {
  const value = String(emoji ?? '').trim();
  if (!value || value.length > 8) throw new Error('Неизвестная реакция');
  return value;
}
