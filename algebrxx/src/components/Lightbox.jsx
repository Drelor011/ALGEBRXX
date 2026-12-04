// Полноэкранный просмотр отправленного изображения.
import { X } from 'lucide-react';
import { useDismissable } from '../lib/useDismissable';

export default function Lightbox({ url, caption, onClose }) {
  useDismissable(onClose);

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Просмотр изображения" onClick={onClose}>
      <div className="lightbox__bar">
        <span className="mono-label">Просмотр</span>
        <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onClose}><X size={22} /></button>
      </div>
      <div className="lightbox__img">
        <img src={url} alt={caption || 'Фото из переписки'} onClick={(e) => e.stopPropagation()} />
      </div>
      {caption ? <div className="lightbox__caption">{caption}</div> : null}
    </div>
  );
}
