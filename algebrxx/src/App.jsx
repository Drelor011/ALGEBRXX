// Корневой компонент: экран входа, каркас из двух панелей и всплывающие уведомления.
import { useEffect } from 'react';
import { app, leftEntry } from './store/app';
import { useMediaQuery } from './lib/useMediaQuery';
import StreetSign from './components/StreetSign';
import Toasts from './components/Toasts';
import Auth from './screens/Auth';
import Chats from './screens/Chats';
import Chat from './screens/Chat';
import ChatInfo from './screens/ChatInfo';
import NewChat from './screens/NewChat';
import Profile from './screens/Profile';
import Settings from './screens/Settings';

/** Левая колонка: список чатов или один из экранов, открытых поверх него. */
function LeftPanel({ entry }) {
  switch (entry.name) {
    case 'new-chat':
      return <NewChat key={entry.query ?? ''} query={entry.query ?? ''} />;
    case 'profile':
      return <Profile key={entry.userId} userId={entry.userId} />;
    case 'settings':
      return <Settings />;
    default:
      return <Chats />;
  }
}

function Placeholder() {
  return (
    <div className="placeholder-chat">
      <StreetSign className="placeholder-chat__art" />
      <h2 className="placeholder-chat__title">Grove Street. Home.</h2>
      <p>Выберите чат в списке слева или начните новый диалог.</p>
    </div>
  );
}

function Shell({ nav }) {
  const wide = useMediaQuery('(min-width: 700px)');
  const rightEntry = [...nav].reverse().find((item) => item.name === 'chat' || item.name === 'info');
  const view = wide || rightEntry ? 'main' : 'list';

  return (
    <div className="shell" data-view={view}>
      <section className="panel panel--list" aria-label="Чаты">
        <LeftPanel entry={leftEntry({ nav })} />
      </section>
      <section className="panel panel--main" aria-label="Переписка">
        {rightEntry?.name === 'chat' ? (
          <Chat key={rightEntry.conversationId} conversationId={rightEntry.conversationId} />
        ) : rightEntry?.name === 'info' ? (
          <ChatInfo key={rightEntry.conversationId} conversationId={rightEntry.conversationId} />
        ) : (
          <Placeholder />
        )}
      </section>
    </div>
  );
}

/** Счётчик непрочитанных в заголовке вкладки: «(3) ALGEBRXX». */
function UnreadTitle() {
  const unread = app.useStore((s) => s.conversations.reduce((sum, conv) => sum + (conv.unread || 0), 0));
  useEffect(() => {
    document.title = unread ? `(${unread}) ALGEBRXX` : 'ALGEBRXX';
  }, [unread]);
  return null;
}

export default function App() {
  const status = app.useStore((s) => s.status);
  const nav = app.useStore((s) => s.nav);
  const top = nav[nav.length - 1];

  return (
    <div className="app">
      {status === 'booting' ? (
        <div className="boot">
          <StreetSign className="boot__art" />
          <span className="wordmark">ALGEBR<em>XX</em></span>
        </div>
      ) : status === 'anonymous' ? (
        <div className="panel">
          {top?.name === 'settings' ? <Settings /> : <Auth />}
        </div>
      ) : (
        <Shell nav={nav} />
      )}
      <UnreadTitle />
      <Toasts />
    </div>
  );
}
