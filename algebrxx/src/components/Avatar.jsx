// Аватар: изображение профиля или инициалы на личном цвете пользователя
// (если не задан — на цвете из палитры по идентификатору).
import { initials, colorFor } from '../lib/util';
import { AVATAR_COLORS } from '../lib/config';

export default function Avatar({ profile, size, square = false, online = false, onBg = false }) {
  const name = profile?.displayName || profile?.username || '?';
  const style = { '--size': size ? `${size}px` : undefined };
  const accent = profile?.accentColor;
  if (!profile?.avatarUrl) style.background = accent || colorFor(profile?.id ?? name, AVATAR_COLORS);
  const classes = ['avatar'];
  if (square) classes.push('avatar--square');
  if (onBg) classes.push('avatar--on-bg');
  return (
    <span className={classes.join(' ')} style={style}>
      {profile?.avatarUrl
        ? <img src={profile.avatarUrl} alt="" draggable="false" />
        : <span className="avatar__initials">{initials(name)}</span>}
      {online ? <span className="online-dot" title="в сети" /> : null}
    </span>
  );
}
