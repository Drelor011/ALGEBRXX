// Список чатов: поиск по перепискам, непрочитанные, статусы, быстрый переход
// к поиску пользователей и созданию группы.
import { useState } from 'react';
import { MessageSquare, Search, Settings, Users } from 'lucide-react';
import { app, navOpenChat, navPush, openProfile } from '../store/app';
import { fmtListTime, messagePreview, plural } from '../lib/util';
import { isEmbedded } from '../lib/settings';
import Avatar from '../components/Avatar';
import NewGroup from '../components/NewGroup';
import StreetSign from '../components/StreetSign';

function ConversationRow({ conv, now, selfId }) {
  const last = conv.lastMessage;
  const sender = conv.type === 'group' ? conv.memberProfiles.find((p) => p.id === last?.senderId) : null;
  const prefix = conv.type === 'group' && last && !last.deleted && last.senderId !== selfId && sender?.displayName ? `${sender.displayName}: ` : '';
  const preview = last
    ? `${prefix}${messagePreview(last, selfId)}`
    : conv.type === 'group'
      ? `${conv.members.length} ${plural(conv.members.length, 'участник', 'участника', 'участников')}`
      : conv.peer?.username ? `@${conv.peer.username}` : '';

  return (
    <button
      type="button"
      className={`list-row conv${conv.unread ? ' conv--unread' : ''}`}
      aria-label={`${conv.title}. ${preview}`}
      onClick={() => navOpenChat(conv.id)}
    >
      {conv.unread ? <span className="conv__pin" aria-hidden="true" /> : null}
      <Avatar
        profile={conv.type === 'group' ? { id: conv.id, displayName: conv.title, avatarUrl: conv.avatarUrl } : conv.peer}
        square={conv.type === 'group'}
        onBg={conv.type === 'dm'}
        online={conv.type === 'dm' && conv.online}
      />
      <span className="list-row__body">
        <span className="conv__top">
          <span className="conv__name truncate">{conv.title}</span>
          <span className="conv__time">{last ? fmtListTime(last.createdAt, now) : ''}</span>
        </span>
        <span className="conv__bottom">
          <span className="conv__preview truncate">{preview}</span>
          {conv.unread ? (
            <span className="badge" aria-label={`${conv.unread} непрочитанных`}>{conv.unread > 99 ? '99+' : conv.unread}</span>
          ) : conv.type === 'group' && conv.onlineCount ? (
            <span className="status-pill status-pill--online">{conv.onlineCount} в сети</span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

export default function Chats() {
  const conversations = app.useStore((s) => s.conversations);
  const selfId = app.useStore((s) => s.self?.id);
  const self = app.useStore((s) => s.self);
  const mode = app.useStore((s) => s.settings.mode);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const needle = query.trim().toLowerCase();
  const visible = needle ? conversations.filter((c) => c.title.toLowerCase().includes(needle)) : conversations;
  const now = new Date();
  const startChat = () => navPush({ name: 'new-chat', query: needle });

  return (
    <>
      <header className="panel-head panel-head--solid">
        <h1 className="wordmark grow">ALGEBR<em>XX</em></h1>
        <button type="button" className="icon-btn" aria-label="Новый чат" title="Новый чат" onClick={startChat}>
          <MessageSquare size={22} />
        </button>
        {isEmbedded() ? null : (
          <button type="button" className="icon-btn" aria-label="Настройки" title="Настройки" onClick={() => navPush({ name: 'settings' })}>
            <Settings size={22} />
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Мой профиль" title="Мой профиль" onClick={() => openProfile(selfId)}>
          <Avatar profile={self} size={32} />
        </button>
      </header>

      <div className="search">
        <Search className="search__icon" size={18} />
        <input
          className="input"
          type="search"
          value={query}
          placeholder="Поиск по чатам"
          aria-label="Поиск по чатам"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="panel-scroll">
        {needle ? (
          <button type="button" className="list-row" onClick={startChat}>
            <span className="new-chat__icon"><Search size={20} /></span>
            <span className="list-row__body">
              <span className="list-row__title">Найти пользователей</span>
              <span className="list-row__note">«{query.trim()}»</span>
            </span>
          </button>
        ) : null}

        {visible.map((conv) => <ConversationRow key={conv.id} conv={conv} now={now} selfId={selfId} />)}

        {!conversations.length && !needle ? (
          <div className="empty">
            <StreetSign className="empty__art" />
            <h2 className="empty__title">Пока пусто</h2>
            <p className="empty__text">Начните личный диалог или соберите группу своих.</p>
            <button type="button" className="btn btn--primary" onClick={startChat}><MessageSquare size={18} /> Новый чат</button>
            <button type="button" className="btn btn--deep" onClick={() => setCreating(true)}><Users size={18} /> Новая группа</button>
            {mode === 'local' ? (
              <p className="list-hint">
                В локальном режиме собеседники живут в этом же браузере. Откройте ALGEBRXX во второй вкладке и зарегистрируйте второй аккаунт — вкладки синхронизируются между собой.
              </p>
            ) : null}
          </div>
        ) : null}

        {needle && !visible.length ? <p className="list-hint">Среди чатов ничего не найдено. Воспользуйтесь поиском пользователей.</p> : null}
      </div>

      {creating ? <NewGroup onClose={() => setCreating(false)} onCreated={(conv) => navOpenChat(conv.id)} /> : null}
    </>
  );
}
