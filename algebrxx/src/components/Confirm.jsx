// Диалог с вопросом и двумя действиями: используется для необратимых операций
// (покинуть группу, удалить участника).
import Modal from './Modal';

export default function Confirm({ title, text, confirmLabel, danger = true, onConfirm, onClose }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Отмена</button>
          <button type="button" className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </button>
        </>
      )}
    >
      <p className="confirm__text">{text}</p>
    </Modal>
  );
}
