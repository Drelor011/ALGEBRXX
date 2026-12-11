// Локальный режим: аккаунты, чаты и сообщения лежат в IndexedDB этого браузера.
// Вкладки синхронизируются через BroadcastChannel, а статусы присутствия и
// подстраховка (например, когда канал недоступен на file://) идут опросом каждые 2 секунды.
import { idb } from '../lib/idb';
import { makePasswordRecord, verifyPassword } from '../lib/crypto';
import { uid, nextTime } from '../lib/util';
import { LIMITS, PRESENCE_INTERVAL_MS, POLL_INTERVAL_MS } from '../lib/config';
import {
  validateUsername, validateDisplayName, validatePassword, validateAbout, validateAccentColor, validateGroupTitle,
  validateMessagePayload, validateReaction,
} from './validate';

const SESSION_KEY = 'algebrxx.session.v1';
const SEEN_KEY = 'algebrxx.seen.v1';
const CHANNEL = 'algebrxx-events';

function readSeen() {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeSeen(seen) {
  localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
}

// Если имя не найдено, всё равно выполняем хэширование: время ответа не должно
// выдавать, какие имена пользователей существуют.
let dummyRecord = null;
async function burnTime(password) {
  dummyRecord ??= await makePasswordRecord('algebrxx-dummy');
  await verifyPassword(password, dummyRecord);
}

export function createLocalBackend() {
  let me = null;
  let handlers = null;
  let channel = null;
  let pollTimer = null;
  let presenceTimer = null;
  const tabId = uid();
  const urlCache = new Map();
  const lastPollAt = new Map();
  const profileStamps = new Map();
  let conversationStamp = '';

  const post = (event) => channel?.postMessage({ ...event, tab: tabId });

  // Object URL для одного и того же вложения должен быть стабильным, иначе
  // список будет перерисовываться при каждом чтении из базы. Кэш держится на
  // записи, а смена вложения (новая метка) освобождает старый URL.
  function mediaUrl(kind, id, blob, stamp) {
    const key = `${kind}:${id}`;
    const cached = urlCache.get(key);
    if (!blob) {
      if (cached) {
        URL.revokeObjectURL(cached.url);
        urlCache.delete(key);
      }
      return null;
    }
    if (cached && cached.stamp === stamp) return cached.url;
    if (cached) URL.revokeObjectURL(cached.url);
    const url = URL.createObjectURL(blob);
    urlCache.set(key, { stamp, url });
    return url;
  }

  function toProfile(account) {
    if (!account) return null;
    return {
      id: account.id,
      username: account.username,
      displayName: account.displayName,
      avatarUrl: mediaUrl('avatar', account.id, account.avatar, account.avatarStamp),
      about: account.about || '',
      accentColor: account.accentColor || null,
      lastSeenAt: readSeen()[account.id] ?? null,
      email: null,
    };
  }

  function toConversation(rec) {
    const members = Object.keys(rec.members);
    return {
      id: rec.id,
      type: rec.type,
      title: rec.title || '',
      avatarUrl: mediaUrl('conv', rec.id, rec.avatar, rec.avatarStamp),
      createdBy: rec.createdBy,
      createdAt: rec.createdAt,
      members,
      memberInfo: rec.members,
      peerId: rec.type === 'dm' ? members.find((id) => id !== me.id) ?? null : null,
    };
  }

  function toMessage(rec) {
    return {
      id: rec.id,
      conversationId: rec.conversationId,
      senderId: rec.senderId,
      type: rec.type,
      body: rec.body || '',
      mediaUrl: mediaUrl('msg', rec.id, rec.blob, rec.createdAt),
      mimeType: rec.mimeType || null,
      meta: rec.meta || {},
      stickerId: rec.stickerId || null,
      createdAt: rec.createdAt,
      deleted: !!rec.deleted,
      reactions: rec.reactions || {},
    };
  }

  async function requireMembership(conversationId) {
    const rec = await idb.get('conversations', conversationId);
    if (!rec?.members[me.id]) throw new Error('Вы не участник этого чата');
    return rec;
  }

  async function getAccount(id) {
    return idb.get('accounts', id);
  }

  async function listOwnConversations() {
    const all = await idb.getAll('conversations');
    return all.filter((c) => c.members[me.id]).map(toConversation);
  }

  async function poll() {
    if (!me || !handlers) return;
    const [conversations, accounts] = await Promise.all([idb.getAll('conversations'), idb.getAll('accounts')]);
    const own = conversations.filter((c) => c.members[me.id]);

    const stamp = JSON.stringify(own);
    if (stamp !== conversationStamp) {
      conversationStamp = stamp;
      handlers.onConversationsChanged();
    }
    for (const account of accounts) {
      const { hash, salt, avatar, ...rest } = account;
      const accountStamp = JSON.stringify(rest) + (avatar ? avatar.size : 0);
      if (profileStamps.get(account.id) !== accountStamp) {
        profileStamps.set(account.id, accountStamp);
        handlers.onProfile(toProfile(account));
      }
    }
    for (const conv of own) {
      const since = lastPollAt.get(conv.id);
      if (!since) {
        lastPollAt.set(conv.id, new Date().toISOString());
        continue;
      }
      const changed = await idb.range('messages', 'byUpdated', [conv.id, since], [conv.id, '\uffff'], { lowerOpen: true });
      changed.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
      for (const rec of changed) {
        handlers.onMessage(toMessage(rec));
        lastPollAt.set(conv.id, rec.updatedAt);
      }
    }
  }

  const heartbeat = () => {
    if (!me) return;
    const at = new Date().toISOString();
    const seen = readSeen();
    seen[me.id] = at;
    writeSeen(seen);
    post({ kind: 'presence', userId: me.id, at });
  };

  const onChannelMessage = (event) => {
    const data = event.data;
    if (!handlers || !data || data.tab === tabId) return;
    (async () => {
      switch (data.kind) {
        case 'conversations':
          conversationStamp = '';
          handlers.onConversationsChanged();
          break;
        case 'message': {
          const rec = await idb.get('messages', data.messageId);
          if (rec) handlers.onMessage(toMessage(rec));
          break;
        }
        case 'profile': {
          const account = await getAccount(data.userId);
          profileStamps.set(data.userId, '');
          handlers.onProfile(toProfile(account));
          break;
        }
        case 'presence':
          handlers.onPresence(data.userId, data.at ?? null);
          break;
        default:
          break;
      }
    })().catch((err) => console.warn('ALGEBRXX: обработка события вкладки', err));
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') heartbeat();
  };
  const onPageHide = () => post({ kind: 'presence', userId: me?.id, at: null });

  function startPresence() {
    heartbeat();
    presenceTimer = setInterval(heartbeat, PRESENCE_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
  }

  function stopPresence() {
    clearInterval(presenceTimer);
    presenceTimer = null;
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
  }

  return {
    mode: 'local',

    async init() {
      try {
        const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
        const account = session ? await getAccount(session.userId) : null;
        if (!account) {
          sessionStorage.removeItem(SESSION_KEY);
          return null;
        }
        me = { id: account.id };
        return toProfile(account);
      } catch {
        return null;
      }
    },

    async signUp({ username, displayName, password }) {
      const name = validateUsername(username);
      const display = validateDisplayName(displayName);
      const secret = validatePassword(password);
      const existing = await idb.getByIndex('accounts', 'username', name);
      if (existing) throw new Error('Имя пользователя уже занято');
      const { salt, hash } = await makePasswordRecord(secret);
      const now = nextTime().toISOString();
      const account = {
        id: uid(), username: name, displayName: display, about: '', avatar: null, avatarStamp: null,
        salt, hash, createdAt: now,
      };
      await idb.put('accounts', account);
      me = { id: account.id };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: account.id }));
      post({ kind: 'profile', userId: account.id });
      return { profile: toProfile(account) };
    },

    async signIn({ identifier, password }) {
      const account = await idb.getByIndex('accounts', 'username', String(identifier ?? '').trim().toLowerCase());
      // Одинаковая ошибка для «нет пользователя» и «неверный пароль»: не раскрываем, какие имена существуют.
      const ok = account ? await verifyPassword(String(password ?? ''), account) : await burnTime(String(password ?? '')).then(() => false);
      if (!account || !ok) throw new Error('Неверное имя пользователя или пароль');
      me = { id: account.id };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: account.id }));
      return toProfile(account);
    },

    async signOut() {
      onPageHide();
      stopPresence();
      sessionStorage.removeItem(SESSION_KEY);
      me = null;
    },

    async getProfile(id) {
      return toProfile(await getAccount(id));
    },

    async getProfiles(ids) {
      const accounts = await idb.getAll('accounts');
      return accounts.filter((a) => ids.includes(a.id)).map(toProfile);
    },

    async searchUsers(query) {
      const q = String(query ?? '').trim().toLowerCase();
      const accounts = await idb.getAll('accounts');
      return accounts
        .filter((a) => a.id !== me.id)
        .filter((a) => !q || a.username.includes(q) || a.displayName.toLowerCase().includes(q))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ru'))
        .slice(0, LIMITS.searchResults)
        .map(toProfile);
    },

    async updateProfile({ displayName, username, about, accentColor, avatarBlob } = {}) {
      const account = await getAccount(me.id);
      if (!account) throw new Error('Аккаунт не найден');
      if (username !== undefined) {
        const name = validateUsername(username);
        if (name !== account.username) {
          const taken = await idb.getByIndex('accounts', 'username', name);
          if (taken && taken.id !== account.id) throw new Error('Имя пользователя уже занято');
          account.username = name;
        }
      }
      if (displayName !== undefined) account.displayName = validateDisplayName(displayName);
      if (about !== undefined) account.about = validateAbout(about);
      if (accentColor !== undefined) account.accentColor = validateAccentColor(accentColor);
      if (avatarBlob !== undefined) {
        account.avatar = avatarBlob || null;
        account.avatarStamp = nextTime().toISOString();
      }
      await idb.put('accounts', account);
      post({ kind: 'profile', userId: account.id });
      return toProfile(account);
    },

    async listConversations() {
      return listOwnConversations();
    },

    async summarize(ids) {
      const out = {};
      for (const id of ids) {
        const conv = await idb.get('conversations', id);
        if (!conv?.members[me.id]) continue;
        const last = await idb.tail('messages', 'byCreated', [id, ''], [id, '\uffff'], 1);
        const since = conv.members[me.id].lastReadAt;
        const fresh = since ? await idb.range('messages', 'byCreated', [id, since], [id, '\uffff'], { lowerOpen: true }) : [];
        out[id] = {
          lastMessage: last[0] ? toMessage(last[0]) : null,
          unread: fresh.filter((m) => m.senderId !== me.id && !m.deleted).length,
        };
      }
      return out;
    },

    async startDirect(userId) {
      if (userId === me.id) throw new Error('Нельзя начать чат с самим собой');
      if (!(await getAccount(userId))) throw new Error('Пользователь не найден');
      const all = await idb.getAll('conversations');
      const existing = all.find((c) => c.type === 'dm' && Object.keys(c.members).length === 2 && c.members[me.id] && c.members[userId]);
      if (existing) return toConversation(existing);
      const now = nextTime().toISOString();
      const rec = {
        id: uid(), type: 'dm', title: '', avatar: null, avatarStamp: null, createdBy: me.id, createdAt: now,
        members: {
          [me.id]: { addedBy: me.id, lastReadAt: now, joinedAt: now },
          [userId]: { addedBy: me.id, lastReadAt: now, joinedAt: now },
        },
      };
      await idb.put('conversations', rec);
      post({ kind: 'conversations' });
      return toConversation(rec);
    },

    async createGroup({ title, memberIds, avatarBlob = null }) {
      const name = validateGroupTitle(title);
      const ids = [...new Set(memberIds)];
      if (ids.includes(me.id)) throw new Error('Себя не нужно добавлять в группу');
      if (ids.length > LIMITS.groupMembersMax) throw new Error(`В группе не больше ${LIMITS.groupMembersMax} участников`);
      for (const id of ids) if (!(await getAccount(id))) throw new Error('Один из пользователей не найден');
      const now = nextTime().toISOString();
      const members = { [me.id]: { addedBy: me.id, lastReadAt: now, joinedAt: now } };
      for (const id of ids) members[id] = { addedBy: me.id, lastReadAt: now, joinedAt: now };
      const rec = {
        id: uid(), type: 'group', title: name, avatar: avatarBlob, avatarStamp: nextTime().toISOString(),
        createdBy: me.id, createdAt: now, members,
      };
      await idb.put('conversations', rec);
      post({ kind: 'conversations' });
      return toConversation(rec);
    },

    async updateGroup(id, { title, avatarBlob } = {}) {
      const rec = await requireMembership(id);
      if (rec.type !== 'group') throw new Error('Это личный чат');
      if (title !== undefined) rec.title = validateGroupTitle(title);
      if (avatarBlob !== undefined) {
        rec.avatar = avatarBlob || null;
        rec.avatarStamp = nextTime().toISOString();
      }
      await idb.put('conversations', rec);
      post({ kind: 'conversations' });
      return toConversation(rec);
    },

    async addMembers(id, userIds) {
      const rec = await requireMembership(id);
      if (rec.type !== 'group') throw new Error('Участников можно добавлять только в группу');
      const ids = [...new Set(userIds)].filter((userId) => !rec.members[userId]);
      if (Object.keys(rec.members).length + ids.length > LIMITS.groupMembersMax) throw new Error(`В группе не больше ${LIMITS.groupMembersMax} участников`);
      const now = new Date().toISOString();
      for (const userId of ids) {
        if (!(await getAccount(userId))) throw new Error('Один из пользователей не найден');
        rec.members[userId] = { addedBy: me.id, lastReadAt: now, joinedAt: now };
      }
      await idb.put('conversations', rec);
      post({ kind: 'conversations' });
    },

    async removeMember(id, userId) {
      const rec = await requireMembership(id);
      if (rec.type !== 'group') throw new Error('Это личный чат');
      const leaving = userId === me.id;
      const removingOther = rec.createdBy === me.id && userId !== me.id;
      if (!leaving && !removingOther) throw new Error('Только создатель группы может удалять участников');
      delete rec.members[userId];
      await idb.put('conversations', rec);
      post({ kind: 'conversations' });
    },

    async loadMessages(conversationId, { before, limit = LIMITS.messagesPage } = {}) {
      await requireMembership(conversationId);
      const upper = before ? [conversationId, before] : [conversationId, '\uffff'];
      const records = await idb.tail('messages', 'byCreated', [conversationId, ''], upper, limit);
      return records.map(toMessage);
    },

    async sendMessage(conversationId, payload) {
      await requireMembership(conversationId);
      const clean = validateMessagePayload(payload);
      const now = nextTime().toISOString();
      const rec = {
        id: uid(), conversationId, senderId: me.id, type: clean.type, body: clean.body,
        blob: clean.blob || null, mimeType: clean.mimeType || null, meta: clean.meta || null,
        stickerId: clean.stickerId || null, createdAt: now, updatedAt: now, deleted: false, reactions: {},
      };
      await idb.put('messages', rec);
      post({ kind: 'message', conversationId, messageId: rec.id });
      return toMessage(rec);
    },

    async deleteMessage(conversationId, messageId) {
      const rec = await idb.get('messages', messageId);
      if (!rec || rec.conversationId !== conversationId) throw new Error('Сообщение не найдено');
      if (rec.senderId !== me.id) throw new Error('Удалять можно только свои сообщения');
      rec.deleted = true;
      rec.body = '';
      rec.blob = null;
      rec.reactions = {};
      rec.updatedAt = nextTime().toISOString();
      await idb.put('messages', rec);
      post({ kind: 'message', conversationId, messageId: rec.id });
      return toMessage(rec);
    },

    async toggleReaction(conversationId, messageId, emoji) {
      await requireMembership(conversationId);
      const value = validateReaction(emoji);
      let found = false;
      await idb.update('messages', messageId, (rec) => {
        if (!rec || rec.conversationId !== conversationId || rec.deleted) return undefined;
        found = true;
        rec.reactions = rec.reactions || {};
        const users = new Set(rec.reactions[value] || []);
        if (users.has(me.id)) users.delete(me.id);
        else users.add(me.id);
        if (users.size) rec.reactions[value] = [...users];
        else delete rec.reactions[value];
        rec.updatedAt = nextTime().toISOString();
        return rec;
      });
      if (!found) throw new Error('Сообщение не найдено');
      post({ kind: 'message', conversationId, messageId });
    },

    async markRead(conversationId) {
      let changed = false;
      await idb.update('conversations', conversationId, (rec) => {
        if (!rec?.members[me.id]) return undefined;
        rec.members[me.id].lastReadAt = new Date().toISOString();
        changed = true;
        return rec;
      });
      if (changed) post({ kind: 'conversations' });
    },

    subscribe(next) {
      handlers = next;
      try {
        channel = new BroadcastChannel(CHANNEL);
        channel.onmessage = onChannelMessage;
      } catch {
        channel = null;
      }
      conversationStamp = '';
      // Уже открытые вкладки сразу узнают, кто в сети.
      const seen = readSeen();
      for (const [userId, at] of Object.entries(seen)) handlers.onPresence(userId, at);
      startPresence();
      poll().catch((err) => console.warn('ALGEBRXX: опрос локальной базы', err));
      pollTimer = setInterval(() => poll().catch((err) => console.warn('ALGEBRXX: опрос локальной базы', err)), POLL_INTERVAL_MS);
      return () => {
        handlers = null;
        clearInterval(pollTimer);
        stopPresence();
        channel?.close();
        channel = null;
      };
    },
  };
}
