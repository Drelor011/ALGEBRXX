// Сведения о чате: для личного — профиль собеседника, для группы — участники,
// название, фотография, добавление участников и выход из группы.
import { useRef, useState } from 'react';
import { ArrowLeft, Camera, LogOut, MessageSquare, Pencil, User, UserPlus, X } from 'lucide-react';
import {
  app, addMembers, navBack, navHome, navOpenChat, openProfile, removeMember, toast, updateGroup, useSeen,
} from '../store/app';
import { fmtSeen, isImageFile, plural } from '../lib/util';
import { LIMITS } from '../lib/config';
import { prepareAvatar } from '../lib/image';
import Avatar from '../components/Avatar';
import Confirm from '../components/Confirm';
import Modal from '../components/Modal';
import PromptDialog from '../components/PromptDialog';
import UserPicker from '../components/UserPicker';

function MemberRow({ conv, userId, profile, canRemove, onRemove }) {
  const { online } = useSeen(profile);
  const isCreator = conv.createdBy === userId;
  const note = [isCreator ? 'создатель' : '', online ? 'в сети' : ''].filter(Boolean).join(' · ');
  return (
    <div className="member-row">
      <button type="button" className="member-row__main" onClick={() => openProfile(userId)} aria-label={`Профиль: ${profile.displayName}`}>
        <Avatar profile={profile} online={online} onBg />
        <span className="member-row__body">
          <span className="member-row__name truncate">{profile.displayName}</span>
          <span className="member-row__note truncate">@{profile.username || '…'}{note ? ` · ${note}` : ''}</span>
        </span>
      </button>
      {canRemove ? (
        <button type="button" className="icon-btn icon-btn--sm icon-btn--danger" aria-label={`Удалить ${profile.displayName} из группы`} onClick={onRemove}>
          <X size={18} />
        </button>
      ) : null}
    </div>
  );
}

export default function ChatInfo({ conversationId }) {
  const conv = app.useStore((s) => s.convById[conversationId]);
  const selfId = app.useStore((s) => s.self?.id);
  const [dialog, setDialog] = useState(null);
  const [picked, setPicked] = useState([]);
  const fileRef = useRef(null);

  const group = conv?.type === 'group';
  const peer = conv && !group ? conv.peer : null;
  const { online, seenAt } = useSeen(peer);
  const member = !!conv?.members.includes(selfId);
  const isCreator = conv?.createdBy === selfId;

  const closeDialog = () => setDialog(null);

  const changeAvatar = async (files) => {
    const file = files?.[0];
    if (!file || !conv) return;
    if (!isImageFile(file)) {
      toast('Можно выбрать только изображение', 'error');
      return;
    }
    try {
      const { blob } = await prepareAvatar(file);
      await updateGroup(conv.id, { avatarBlob: blob });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const leave = async () => {
    await removeMember(conversationId, selfId);
    closeDialog();
    navHome();
  };

  return (
    <div className="info">
      <header className="panel-head panel-head--solid">
        <button type="button" className="icon-btn only-mobile" aria-label="Назад" onClick={navBack}><ArrowLeft size={22} /></button>
        <h1 className="panel-head__title">Сведения о чате</h1>
      </header>

      <div className="panel-scroll screen-enter">
        {!conv ? (
          <div className="empty">
            <h2 className="empty__title">Чат недоступен</h2>
            <p className="empty__text">Вы больше не участник этой переписки.</p>
            <button type="button" className="btn btn--primary" onClick={navHome}>К списку чатов</button>
          </div>
        ) : (
          <>
            <div className="info__head">
              {group && member ? (
                <button type="button" className="avatar-button" aria-label="Изменить фотографию группы" onClick={() => fileRef.current?.click()}>
                  <Avatar profile={{ displayName: conv.title, avatarUrl: conv.avatarUrl }} square />
                  <span className="avatar-button__hint"><Camera size={16} /> Фото</span>
                </button>
              ) : (
                <Avatar
                  profile={group ? { displayName: conv.title, avatarUrl: conv.avatarUrl } : peer}
                  square={group}
                  onBg
                  online={online}
                />
              )}
              <h2 className="info__title">{conv.title}</h2>
              <span className={`status-pill${online ? ' status-pill--online' : ''}`}>
                {group
                  ? `${conv.members.length} ${plural(conv.members.length, 'участник', 'участника', 'участников')}${conv.onlineCount ? ` · ${conv.onlineCount} в сети` : ''}`
                  : fmtSeen(seenAt, online)}
              </span>
            </div>

            {group ? (
              <>
                <section className="card card--flush">
                  <span className="mono-label">Участники</span>
                  <div className="member-list">
                    {conv.memberProfiles.map((profile) => (
                      <MemberRow
                        key={profile.id}
                        conv={conv}
                        userId={profile.id}
                        profile={profile}
                        canRemove={member && isCreator && profile.id !== selfId}
                        onRemove={() => setDialog({ type: 'remove', userId: profile.id, name: profile.displayName })}
                      />
                    ))}
                  </div>
                </section>

                {member ? (
                  <section className="card card--flush">
                    <div className="action-list">
                      <button type="button" className="action-list__item" onClick={() => { setPicked([]); setDialog({ type: 'add' }); }}>
                        <UserPlus size={18} /> Добавить участников
                      </button>
                      <button type="button" className="action-list__item" onClick={() => setDialog({ type: 'rename' })}>
                        <Pencil size={18} /> Изменить название
                      </button>
                      {conv.avatarUrl ? (
                        <button type="button" className="action-list__item" onClick={() => updateGroup(conv.id, { avatarBlob: null })}>
                          <Camera size={18} /> Убрать фотографию
                        </button>
                      ) : null}
                      <button type="button" className="action-list__item action-list__item--danger" onClick={() => setDialog({ type: 'leave' })}>
                        <LogOut size={18} /> Покинуть группу
                      </button>
                    </div>
                  </section>
                ) : null}
              </>
            ) : (
              <>
                {peer?.about ? (
                  <section className="card">
                    <span className="mono-label">О себе</span>
                    <p className="prewrap">{peer.about}</p>
                  </section>
                ) : null}
                <section className="card card--flush">
                  <div className="action-list">
                    <button type="button" className="action-list__item" onClick={() => openProfile(peer.id)}>
                      <User size={18} /> Открыть профиль
                    </button>
                    <button type="button" className="action-list__item" onClick={() => navOpenChat(conversationId)}>
                      <MessageSquare size={18} /> Перейти к переписке
                    </button>
                  </div>
                </section>
              </>
            )}
          </>
        )}
      </div>

      {dialog?.type === 'add' ? (
        <Modal
          title="Добавить участников"
          onClose={closeDialog}
          wide
          footer={(
            <>
              <button type="button" className="btn btn--ghost" onClick={closeDialog}>Отмена</button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={!picked.length}
                onClick={async () => {
                  await addMembers(conversationId, picked);
                  closeDialog();
                }}
              >
                Добавить{picked.length ? ` · ${picked.length}` : ''}
              </button>
            </>
          )}
        >
          <UserPicker exclude={conv?.members ?? []} selected={picked} onChange={setPicked} emptyHint="Нет никого, кого можно добавить: все знакомые уже в группе." />
        </Modal>
      ) : null}

      {dialog?.type === 'rename' ? (
        <PromptDialog
          title="Название группы"
          label="Новое название"
          initialValue={conv?.title ?? ''}
          maxLength={LIMITS.groupTitleMax}
          submitLabel="Сохранить"
          onClose={closeDialog}
          onSubmit={async (title) => !!(await updateGroup(conversationId, { title }))}
        />
      ) : null}

      {dialog?.type === 'leave' ? (
        <Confirm
          title="Покинуть группу?"
          text="Вы перестанете получать сообщения этой группы. Вернуться можно будет только по новому приглашению."
          confirmLabel="Покинуть"
          onClose={closeDialog}
          onConfirm={leave}
        />
      ) : null}

      {dialog?.type === 'remove' ? (
        <Confirm
          title="Удалить участника?"
          text={`${dialog.name} будет удалён(а) из группы «${conv?.title ?? ''}» и перестанет видеть новые сообщения.`}
          confirmLabel="Удалить"
          onClose={closeDialog}
          onConfirm={async () => {
            await removeMember(conversationId, dialog.userId);
            closeDialog();
          }}
        />
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          changeAvatar(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
