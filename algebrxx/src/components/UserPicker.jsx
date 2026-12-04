// Список пользователей с поиском и множественным выбором: выбор участников
// при создании группы и добавление в существующую.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { app, searchUsers, toast } from '../store/app';
import { debounce } from '../lib/util';
import Avatar from './Avatar';

export default function UserPicker({ exclude = [], selected, onChange, emptyHint, autoFocus = true, initialQuery = '' }) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const requestSeq = useRef(0);
  const selfId = app.useStore((s) => s.self?.id);
  const mode = app.useStore((s) => s.settings.mode);

  const run = useMemo(() => debounce(async (value) => {
    const seq = ++requestSeq.current;
    setSearching(true);
    try {
      const found = await searchUsers(value);
      // Ответ устарел, если пользователь уже изменил запрос.
      if (seq === requestSeq.current) setResults(found);
    } catch (err) {
      if (seq === requestSeq.current) {
        setResults([]);
        toast(err.message, 'error');
      }
    } finally {
      if (seq === requestSeq.current) setSearching(false);
    }
  }, 250), []);

  useEffect(() => {
    run(query);
    return () => run.cancel();
  }, [query, run]);

  const hidden = new Set([...exclude, selfId]);
  const list = (results ?? []).filter((user) => !hidden.has(user.id));
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="user-picker">
      <div className="search">
        <Search className="search__icon" size={18} />
        <input
          className="input"
          type="search"
          value={query}
          placeholder="Имя или @username"
          aria-label="Поиск пользователей"
          autoFocus={autoFocus}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {list.length ? (
        <div className="user-picker__list">
          {list.map((user) => {
            const active = selected.includes(user.id);
            return (
              <button key={user.id} type="button" className="list-row" aria-pressed={active} onClick={() => toggle(user.id)}>
                <Avatar profile={user} />
                <span className="list-row__body">
                  <span className="list-row__title">{user.displayName}</span>
                  <span className="list-row__note">@{user.username}</span>
                </span>
                <span className="check" aria-hidden="true"><Check size={14} /></span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="hint user-picker__hint">
          {results === null || searching
            ? 'Идёт поиск…'
            : mode === 'local'
              ? emptyHint ?? 'Других пользователей пока нет. Откройте ALGEBRXX во второй вкладке браузера и зарегистрируйте второй аккаунт — вкладки видят друг друга.'
              : 'Никого не найдено. Проверьте имя или @username'}
        </p>
      )}
    </div>
  );
}
