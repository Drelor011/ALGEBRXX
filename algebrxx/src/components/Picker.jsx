// Панель над полем ввода: эмодзи для текста и стикеры для отправки.
import { useState } from 'react';
import { Smile, Sticker as StickerIcon, X } from 'lucide-react';
import { useDismissable } from '../lib/useDismissable';
import { EMOJI, STICKERS } from './stickers';

export default function Picker({ onEmoji, onSticker, onClose }) {
  const [tab, setTab] = useState('emoji');
  // Системная кнопка «Назад» на Android и Esc закрывают панель, а не чат.
  useDismissable(onClose);

  return (
    <div className="picker" role="dialog" aria-label="Эмодзи и стикеры">
      <div className="picker__tabs">
        <button type="button" className="picker__tab" aria-pressed={tab === 'emoji'} onClick={() => setTab('emoji')}>
          <Smile size={18} /> Эмодзи
        </button>
        <button type="button" className="picker__tab" aria-pressed={tab === 'stickers'} onClick={() => setTab('stickers')}>
          <StickerIcon size={18} /> Стикеры
        </button>
        <button type="button" className="icon-btn icon-btn--sm" aria-label="Закрыть панель" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className={`picker__grid${tab === 'stickers' ? ' picker__grid--stickers' : ''}`}>
        {tab === 'emoji'
          ? EMOJI.map((emoji) => (
            <button key={emoji} type="button" className="emoji-btn" aria-label={`Вставить ${emoji}`} onClick={() => onEmoji(emoji)}>
              {emoji}
            </button>
          ))
          : STICKERS.map(({ id, label, Sticker: Art }) => (
            <button key={id} type="button" className="sticker-btn" aria-label={`Отправить стикер: ${label}`} onClick={() => onSticker(id)}>
              <Art />
            </button>
          ))}
      </div>
    </div>
  );
}
