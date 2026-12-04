// Новый чат: поиск пользователя по имени или @username и переход в личный
// диалог с ним; отсюда же создаётся группа.
import { useState } from 'react';
import { ArrowLeft, Users } from 'lucide-react';
import { app, navBack, navOpenChat, startDirect } from '../store/app';
import UserPicker from '../components/UserPicker';
import NewGroup from '../components/NewGroup';

export default function NewChat({ query = '' }) {
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);

  const start = async ([userId]) => {
    if (!userId || busy) return;
    setBusy(true);
    try {
      const conversation = await startDirect(userId);
      if (conversation) navOpenChat(conversation.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="panel-head panel-head--solid">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={navBack}><ArrowLeft size={22} /></button>
        <h1 className="panel-head__title grow">Новый чат</h1>
        {busy ? <span className="spinner" aria-label="Загрузка" /> : null}
      </header>

      <div className="panel-scroll screen-enter">
        <div className="new-chat">
          <UserPicker selected={[]} onChange={start} initialQuery={query} />
          <button type="button" className="list-row" onClick={() => setCreating(true)}>
            <span className="new-chat__icon new-chat__icon--group"><Users size={20} /></span>
            <span className="list-row__body">
              <span className="list-row__title">Новая группа</span>
              <span className="list-row__note">Выберите участников и название</span>
            </span>
          </button>
        </div>
      </div>

      {creating ? <NewGroup onClose={() => setCreating(false)} onCreated={(conv) => navOpenChat(conv.id)} /> : null}
    </>
  );
}
