// Сообщение в ленте: пузырь с текстом, фото, голосовым или стикером, реакции,
// время и статус доставки. Действия открываются наведением (мышь) или
// долгим нажатием и правой кнопкой (сенсорный экран).
import { memo, useRef } from 'react';
import { AlertCircle, Check, CheckCheck, Clock, MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import { fmtTime, linkify, colorFor } from '../lib/util';
import { NAME_COLORS } from '../lib/config';
import { deleteMessage, retryMessage, toggleReaction } from '../store/app';
import VoiceMessage from './VoiceMessage';
import { Sticker, QUICK_REACTIONS } from './stickers';

// Сообщения одного автора в пределах этого интервала рисуются одной группой.
const GROUP_GAP_MS = 5 * 60 * 1000;
const IMAGE_MAX_HEIGHT = 380;
const HOVER_REACTIONS = QUICK_REACTIONS.slice(0, 3);

// Группу продолжают только текстовые сообщения одного автора: фото, голосовые
// и стикеры всегда стоят отдельно — с обычным отступом и «хвостиком».
const continuesGroup = (prev, msg) => !!prev && !!msg
  && prev.senderId === msg.senderId
  && !prev.deleted && !msg.deleted
  && prev.type === 'text' && msg.type === 'text'
  && Date.parse(msg.createdAt) - Date.parse(prev.createdAt) < GROUP_GAP_MS;

function fitImage(width, height, maxWidth) {
  const scale = Math.min(1, maxWidth / width, IMAGE_MAX_HEIGHT / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Текст сообщения со ссылками: открываются в новой вкладке. */
function Text({ body }) {
  const parts = linkify(body);
  if (parts.length === 1 && parts[0].type === 'text') return body;
  return parts.map((part, i) => (part.type === 'link'
    ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">{part.value}</a>
    : part.value));
}

/** Время и статус своего сообщения. mode: float — в конце последней строки, below — под сообщением. */
function TimeStamp({ msg, own, read, mode = 'float' }) {
  return (
    <span className={`bubble__meta bubble__meta--${mode}`}>
      {fmtTime(msg.createdAt)}
      {own ? (
        <span className={`bubble__status${msg.failed ? ' bubble__status--failed' : read ? ' bubble__status--read' : ''}`}>
          {msg.pending
            ? <Clock size={13} />
            : msg.failed
              ? <AlertCircle size={13} />
              : read
                ? <CheckCheck size={15} />
                : <Check size={15} />}
        </span>
      ) : null}
    </span>
  );
}

function MessageImpl({ msg, conv, prev, next, selfId, maxImageWidth, senderProfile, onOpenImage, onMenu }) {
  const pressTimer = useRef(null);
  const pressOrigin = useRef(null);
  const suppressClick = useRef(false);
  const own = msg.senderId === selfId;
  const group = conv.type === 'group';
  const head = !continuesGroup(prev, msg);
  const tail = !continuesGroup(msg, next);
  // Свои сообщения всегда показывают статус; чужие — время только у последнего в группе.
  const showMeta = own || tail;
  const read = own && !msg.pending && !msg.failed
    && conv.members.filter((id) => id !== selfId)
      .every((id) => Date.parse(conv.memberInfo?.[id]?.lastReadAt ?? '') >= Date.parse(msg.createdAt));
  const reactions = Object.entries(msg.reactions ?? {}).sort((a, b) => b[1].length - a[1].length);
  const imageSize = msg.meta?.width && msg.meta?.height ? fitImage(msg.meta.width, msg.meta.height, maxImageWidth) : undefined;

  // Долгое нажатие на сенсорном экране открывает меню действий.
  const pressDown = (e) => {
    if (e.pointerType === 'mouse') return;
    pressOrigin.current = [e.clientX, e.clientY];
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      suppressClick.current = true;
      onMenu(msg);
    }, 420);
  };
  const pressCancel = () => {
    clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const pressMove = (e) => {
    const origin = pressOrigin.current;
    if (origin && Math.hypot(e.clientX - origin[0], e.clientY - origin[1]) > 10) pressCancel();
  };
  const clickImage = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onOpenImage(msg);
  };

  const classes = ['msg-row', `msg-row--${msg.type}`];
  if (own) classes.push('msg-row--own');
  if (!head) classes.push('msg-row--compact');
  const bubbleClasses = ['bubble', `bubble--${msg.deleted ? 'deleted' : msg.type}`];
  if (head) bubbleClasses.push('bubble--first');
  if (msg.pending) bubbleClasses.push('bubble--pending');
  if (msg.failed) bubbleClasses.push('bubble--failed');

  let content;
  if (msg.deleted) {
    content = <div className="bubble__text">Сообщение удалено</div>;
  } else if (msg.type === 'image') {
    content = (
      <>
        <img src={msg.mediaUrl ?? undefined} alt={msg.body || 'Фото'} loading="lazy" draggable="false" onClick={clickImage} style={imageSize} />
        {msg.body ? <div className="bubble__text">{msg.body}</div> : null}
      </>
    );
  } else if (msg.type === 'voice') {
    content = <VoiceMessage msg={msg} />;
  } else if (msg.type === 'sticker') {
    content = <Sticker id={msg.stickerId} className="sticker" />;
  } else {
    content = <div className="bubble__text"><Text body={msg.body} /></div>;
  }

  // Где показывать время: текст и подпись к фото — в конце текста, остальное — отдельно.
  const metaMode = msg.deleted || msg.type === 'text' || (msg.type === 'image' && msg.body) ? 'float' : msg.type === 'voice' ? 'inline' : 'below';

  return (
    <div className={classes.join(' ')} style={group && !own ? { '--name-color': senderProfile?.accentColor || colorFor(msg.senderId, NAME_COLORS) } : undefined}>
      {group && !own && head && !msg.deleted ? (
        <span className="msg__sender">{senderProfile?.displayName || '…'}</span>
      ) : null}

      <div
        className={bubbleClasses.join(' ')}
        onPointerDown={pressDown}
        onPointerUp={pressCancel}
        onPointerLeave={pressCancel}
        onPointerCancel={pressCancel}
        onPointerMove={pressMove}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!msg.deleted) onMenu(msg);
        }}
      >
        {content}
        {showMeta ? <TimeStamp msg={msg} own={own} read={read} mode={metaMode} /> : null}
      </div>

      {!msg.deleted && !msg.pending && !msg.failed ? (
        <div className="msg-actions">
          {HOVER_REACTIONS.map((emoji) => (
            <button key={emoji} type="button" className="icon-btn reaction__emoji" aria-label={`Реакция ${emoji}`} onClick={() => toggleReaction(conv.id, msg.id, emoji)}>
              {emoji}
            </button>
          ))}
          <button type="button" className="icon-btn" aria-label="Ещё действия" onClick={() => onMenu(msg)}><MoreHorizontal size={17} /></button>
          {own ? (
            <button type="button" className="icon-btn icon-btn--danger" aria-label="Удалить сообщение" onClick={() => deleteMessage(conv.id, msg.id)}>
              <Trash2 size={16} />
            </button>
          ) : null}
        </div>
      ) : null}

      {reactions.length ? (
        <div className="reactions">
          {reactions.map(([emoji, users]) => {
            const mine = users.includes(selfId);
            return (
              <button
                key={emoji}
                type="button"
                className={`reaction${mine ? ' reaction--mine' : ''}`}
                aria-pressed={mine}
                aria-label={`${emoji}: ${users.length}. Нажать, чтобы ${mine ? 'убрать' : 'поставить'}`}
                onClick={() => toggleReaction(conv.id, msg.id, emoji)}
              >
                <span className="reaction__emoji">{emoji}</span>
                <span>{users.length}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {msg.failed ? (
        <div className="msg-fail">
          <AlertCircle size={14} />
          <span>Не отправлено{msg.error ? `: ${msg.error}` : ''}</span>
          <button type="button" className="btn btn--text btn--sm" onClick={() => retryMessage(conv.id, msg.id)}>
            <RotateCcw size={14} /> Повторить
          </button>
        </div>
      ) : null}
    </div>
  );
}

const Message = memo(MessageImpl);
export default Message;
