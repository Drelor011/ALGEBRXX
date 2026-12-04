// Создание группы: название, выбор участников и (по желанию) фотография.
import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { createGroup, toast } from '../store/app';
import { closeModalsThen } from '../lib/history';
import { prepareAvatar } from '../lib/image';
import { isImageFile } from '../lib/util';
import { LIMITS } from '../lib/config';
import Avatar from './Avatar';
import Modal from './Modal';
import UserPicker from './UserPicker';

export default function NewGroup({ onClose, onCreated }) {
  const [title, setTitle] = useState('');
  const [members, setMembers] = useState([]);
  const [avatar, setAvatar] = useState(null);
  const [creating, setCreating] = useState(false);
  const fileRef = useRef(null);

  const pickAvatar = async (files) => {
    const file = files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      toast('Можно выбрать только изображение', 'error');
      return;
    }
    try {
      const { blob } = await prepareAvatar(file);
      setAvatar((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { blob, url: URL.createObjectURL(blob) };
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submit = async () => {
    if (!title.trim() || creating) return;
    setCreating(true);
    try {
      const conversation = await createGroup({ title: title.trim(), memberIds: members, avatarBlob: avatar?.blob ?? null });
      if (conversation) {
        if (avatar) URL.revokeObjectURL(avatar.url);
        // Чат открывается, когда диалог уже убрал свою запись из history.
        closeModalsThen(() => {
          onClose();
          onCreated?.(conversation);
        });
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      title="Новая группа"
      onClose={onClose}
      wide
      footer={(
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn--primary" disabled={!title.trim() || creating} onClick={submit}>
            {creating ? <span className="spinner" /> : null}
            Создать группу
          </button>
        </>
      )}
    >
      <div className="stack">
        <div className="group-editor">
          <button type="button" className="group-editor__avatar" aria-label="Выбрать фотографию группы" onClick={() => fileRef.current?.click()}>
            <Avatar profile={{ displayName: title, avatarUrl: avatar?.url ?? null }} size={64} square />
            <span className="group-editor__camera"><Camera size={16} /></span>
          </button>
          <label className="field grow">
            <span className="field__label">Название группы</span>
            <input
              className="input"
              value={title}
              maxLength={LIMITS.groupTitleMax}
              placeholder="Например: Grove Street Families"
              autoFocus
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          </label>
        </div>
        <div>
          <span className="mono-label">Участники{members.length ? ` · выбрано ${members.length}` : ''}</span>
          <UserPicker selected={members} onChange={setMembers} autoFocus={false} />
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickAvatar(e.target.files); e.target.value = ''; }} />
    </Modal>
  );
}
