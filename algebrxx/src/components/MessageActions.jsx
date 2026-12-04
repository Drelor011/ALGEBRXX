// Меню сообщения (долгое нажатие, правая кнопка, кнопка «Ещё»): быстрые
// реакции, копирование текста и удаление своего сообщения.
import { Copy, Trash2 } from 'lucide-react';
import { app, toast, deleteMessage, toggleReaction } from '../store/app';
import Modal from './Modal';
import { QUICK_REACTIONS } from './stickers';

export default function MessageActions({ msg, onClose }) {
  const selfId = app.get().self?.id;
  const own = msg.senderId === selfId;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg.body);
      toast('Текст скопирован');
    } catch {
      toast('Не удалось скопировать текст', 'error');
    }
    onClose();
  };

  return (
    <Modal title="Сообщение" onClose={onClose}>
      <div className="quick-reactions">
        {QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className={`quick-reaction${(msg.reactions?.[emoji] ?? []).includes(selfId) ? ' quick-reaction--mine' : ''}`}
            aria-label={`Реакция ${emoji}`}
            onClick={() => {
              toggleReaction(msg.conversationId, msg.id, emoji);
              onClose();
            }}
          >
            {emoji}
          </button>
        ))}
      </div>
      <div className="action-list">
        {msg.type === 'text' && msg.body ? (
          <button type="button" className="action-list__item" onClick={copy}><Copy size={18} /> Копировать текст</button>
        ) : null}
        {own ? (
          <button type="button" className="action-list__item action-list__item--danger" onClick={() => { deleteMessage(msg.conversationId, msg.id); onClose(); }}>
            <Trash2 size={18} /> Удалить сообщение
          </button>
        ) : null}
      </div>
    </Modal>
  );
}
