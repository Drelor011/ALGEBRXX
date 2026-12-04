// Диалог с одним текстовым полем (переименование группы и подобные операции).
import { useState } from 'react';
import Modal from './Modal';

export default function PromptDialog({ title, label, initialValue = '', maxLength, submitLabel, onSubmit, onClose }) {
  const [value, setValue] = useState(initialValue);

  const submit = async () => {
    if (!value.trim()) return;
    const ok = await onSubmit(value.trim());
    // Ошибка остаётся в диалоге: стор уже показал её уведомлением.
    if (ok !== false) onClose();
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn--primary" disabled={!value.trim()} onClick={submit}>{submitLabel}</button>
        </>
      )}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="field">
          <span className="field__label">{label}</span>
          <input className="input" value={value} maxLength={maxLength} autoFocus onChange={(e) => setValue(e.target.value)} />
        </label>
      </form>
    </Modal>
  );
}
