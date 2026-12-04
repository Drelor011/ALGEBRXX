// Экран переписки: заголовок со статусом, лента сообщений с разделителями по
// дням, автоматическая отметка о прочтении и подгрузка старых сообщений.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Info } from 'lucide-react';
import { app, loadMessages, markRead, navBack, navHome, openInfo, useSeen } from '../store/app';
import { fmtDayLabel, fmtSeen, plural } from '../lib/util';
import { useMediaQuery } from '../lib/useMediaQuery';
import Avatar from '../components/Avatar';
import Composer from '../components/Composer';
import Lightbox from '../components/Lightbox';
import Message from '../components/Message';
import MessageActions from '../components/MessageActions';
import StreetSign from '../components/StreetSign';

const EMPTY_ENTRY = { list: [], loading: false, ready: false, hasMore: false, error: null };
// Расстояние от низа ленты, ближе к которому новые сообщения прокручивают её вниз.
const STICK_DISTANCE = 80;

export default function Chat({ conversationId }) {
  const conv = app.useStore((s) => s.convById[conversationId]);
  const entry = app.useStore((s) => s.messages[conversationId]) ?? EMPTY_ENTRY;
  const selfId = app.useStore((s) => s.self?.id);
  const profiles = app.useStore((s) => s.profiles);
  const nav = app.useStore((s) => s.nav);
  const wide = useMediaQuery('(min-width: 700px)');
  const [lightbox, setLightbox] = useState(null);
  const [menu, setMenu] = useState(null);
  const [unreadBelow, setUnreadBelow] = useState(0);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState === 'visible');
  const [viewWidth, setViewWidth] = useState(0);
  const scrollRef = useRef(null);
  const stickRef = useRef(true);
  const heightRef = useRef(0);
  const firstIdRef = useRef(undefined);
  const firstTimeRef = useRef(null);
  const lastIdRef = useRef(undefined);
  const readyRef = useRef(false);
  const list = entry.list;

  // Видна ли лента: на телефоне — только когда чат верхний экран, на широком
  // экране панель чата видна, даже если слева открыты настройки или профиль.
  const shownEntry = [...nav].reverse().find((item) => item.name === 'chat' || item.name === 'info');
  const shown = shownEntry?.name === 'chat' && shownEntry.conversationId === conversationId && (wide || nav[nav.length - 1] === shownEntry);

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    if (conv) loadMessages(conversationId);
  }, [conversationId, !!conv]);

  // Открытый и видимый чат отмечается прочитанным, как только сообщения загружены.
  useEffect(() => {
    if (conv?.unread && entry.ready && shown && pageVisible) markRead(conversationId);
  }, [conv?.unread, entry.ready, shown, pageVisible, conversationId]);

  // Ширина ленты задаёт размер фотографий в сообщениях; при смене высоты
  // (открылась клавиатура) лента остаётся прижатой к низу.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => {
      setViewWidth(el.clientWidth);
      if (stickRef.current) el.scrollTop = el.scrollHeight;
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Фотографии занимают место только после загрузки: не даём им сдвинуть ленту.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const onLoad = () => {
      if (stickRef.current) el.scrollTop = el.scrollHeight;
    };
    el.addEventListener('load', onLoad, true);
    return () => el.removeEventListener('load', onLoad, true);
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (readyRef.current && last && last.id !== lastIdRef.current) {
      // Своё новое сообщение всегда показывает последним, чужие не дёргают ленту.
      if (last.senderId === selfId) stickRef.current = true;
      else if (!stickRef.current) setUnreadBelow((count) => count + 1);
    }
    const prepended = readyRef.current && first && first.id !== firstIdRef.current && firstTimeRef.current && first.createdAt < firstTimeRef.current;
    if (prepended) {
      // Подгружены старые сообщения: сохраняем положение относительно прочитанного.
      el.scrollTop += el.scrollHeight - heightRef.current;
    } else if (stickRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    readyRef.current = entry.ready;
    firstIdRef.current = first?.id;
    firstTimeRef.current = first?.createdAt ?? null;
    lastIdRef.current = last?.id;
    heightRef.current = el.scrollHeight;
  }, [list]);

  const onScroll = () => {
    const el = scrollRef.current;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_DISTANCE;
    if (stickRef.current) setUnreadBelow(0);
  };

  const openImage = useCallback((msg) => setLightbox(msg), []);
  const openMenu = useCallback((msg) => setMenu(msg), []);

  // Все хуки объявлены до возможного раннего возврата ниже.
  const group = conv?.type === 'group';
  const peer = conv && !group ? conv.peer : null;
  const { online, seenAt } = useSeen(peer);

  if (!conv) {
    return (
      <div className="chat">
        <header className="panel-head panel-head--solid">
          <button type="button" className="icon-btn only-mobile" aria-label="Назад" onClick={navBack}><ArrowLeft size={22} /></button>
          <h1 className="panel-head__title">Чат недоступен</h1>
        </header>
        <div className="empty">
          <h2 className="empty__title">Чат недоступен</h2>
          <p className="empty__text">Вы больше не участник этой переписки, либо чат был удалён.</p>
          <button type="button" className="btn btn--primary" onClick={navHome}>К списку чатов</button>
        </div>
      </div>
    );
  }

  const member = conv.members.includes(selfId);
  const statusText = group
    ? `${conv.members.length} ${plural(conv.members.length, 'участник', 'участника', 'участников')}${conv.onlineCount ? ` · ${conv.onlineCount} в сети` : ''}`
    : fmtSeen(seenAt, online);
  const maxImageWidth = Math.max(120, Math.min(340, (viewWidth - 28) * 0.8));

  const items = [];
  let day = null;
  for (let i = 0; i < list.length; i += 1) {
    const msg = list[i];
    const label = fmtDayLabel(msg.createdAt);
    if (label !== day) {
      day = label;
      items.push(<div key={`day-${msg.id}`} className="date-sep">{label}</div>);
    }
    items.push(
      <Message
        key={msg.id}
        msg={msg}
        conv={conv}
        prev={list[i - 1]}
        next={list[i + 1]}
        selfId={selfId}
        maxImageWidth={maxImageWidth}
        senderProfile={profiles[msg.senderId]}
        onOpenImage={openImage}
        onMenu={openMenu}
      />,
    );
  }

  return (
    <div className="chat">
      <header className="panel-head panel-head--solid">
        <button type="button" className="icon-btn only-mobile" aria-label="Назад" onClick={navBack}><ArrowLeft size={22} /></button>
        <button type="button" className="chat__user" onClick={() => openInfo(conversationId)}>
          <Avatar
            profile={group ? { id: conv.id, displayName: conv.title, avatarUrl: conv.avatarUrl } : peer}
            square={group}
            onBg
            online={online}
          />
          <span className="chat__body">
            <span className="chat__name truncate">{conv.title}</span>
            <span className={`chat__status truncate${online ? ' chat__status--online' : ''}`}>{statusText}</span>
          </span>
        </button>
        <button type="button" className="icon-btn" aria-label="Сведения о чате" title="Сведения о чате" onClick={() => openInfo(conversationId)}>
          <Info size={22} />
        </button>
      </header>

      <div className="chat__feed">
        <div className="chat__scroll" ref={scrollRef} onScroll={onScroll}>
          <div className="chat__col">
            {entry.hasMore ? (
              <button type="button" className="load-more" disabled={entry.loading} onClick={() => loadMessages(conversationId, { more: true })}>
                {entry.loading ? 'Загрузка…' : 'Загрузить ещё'}
              </button>
            ) : null}
            {items}
            {entry.error ? (
              <div className="chat-notice">
                <p className="error-text">Не удалось загрузить сообщения: {entry.error}</p>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => loadMessages(conversationId)}>Повторить</button>
              </div>
            ) : null}
            {entry.ready && !list.length ? (
              <div className="chat-start">
                <StreetSign className="chat-start__art" />
                <p className="chat-start__title">{group ? `Группа «${conv.title}» создана` : `Это начало переписки с ${conv.title}`}</p>
                <p className="muted">Отправьте сообщение, фото, голосовое или стикер.</p>
              </div>
            ) : null}
          </div>
        </div>
        {unreadBelow ? (
          <button
            type="button"
            className="new-messages"
            onClick={() => {
              stickRef.current = true;
              scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
            }}
          >
            <ArrowDown size={16} />
            {unreadBelow} {plural(unreadBelow, 'новое сообщение', 'новых сообщения', 'новых сообщений')}
          </button>
        ) : null}
      </div>

      {member ? <Composer key={conversationId} conversationId={conversationId} /> : (
        <div className="chat-notice chat-notice--bar">
          <p>Вы не участник этой группы — отправка сообщений недоступна.</p>
          <button type="button" className="btn btn--ghost btn--sm" onClick={navHome}>К списку чатов</button>
        </div>
      )}

      {lightbox?.mediaUrl ? <Lightbox url={lightbox.mediaUrl} caption={lightbox.body} onClose={() => setLightbox(null)} /> : null}
      {menu ? <MessageActions msg={menu} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}
