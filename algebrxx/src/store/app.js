// Стор приложения: сессия, профили, список чатов, кэш сообщений, навигация.
// Все действия обращаются к бэкенду через единый контракт; события реального
// времени (новые сообщения, реакции, присутствие) приходят через subscribe.
import { createStore } from '../lib/store';
import { loadSettings } from '../lib/settings';
import { resetHistoryState, onBack, modalCount, forgetModals } from '../lib/history';
import { createBackend } from '../backend';
import { ONLINE_WINDOW_MS, LIMITS } from '../lib/config';

const ROOT = { name: 'chats' };

let backend = null;
let unsubscribe = null;
let refreshing = false;
let refreshQueued = false;
let refreshTimer = null;
let tempSeq = 0;
let toastSeq = 0;
// Идентификаторы уже виденных сообщений: по ним событие отличает новое
// сообщение от повторной доставки и не задваивает счётчик непрочитанных.
const knownIds = new Map();

export const app = createStore({
  status: 'booting',
  settings: {},
  self: null,
  profiles: {},
  convs: [],
  conversations: [],
  convById: {},
  messages: {},
  presence: {},
  now: Date.now(),
  nav: [ROOT],
  toasts: [],
});

const selfId = () => app.get().self?.id;

function isOnline(state, userId) {
  const at = state.presence[userId];
  return typeof at === 'string' && state.now - Date.parse(at) < ONLINE_WINDOW_MS;
}

const placeholder = (id) => ({ id, username: '', displayName: '…', avatarUrl: null, about: '', lastSeenAt: null, email: null });

// Производный список чатов (заголовок, аватар, статус) пересчитывается только
// при изменении своих источников, чтобы компоненты не перерисовывались впустую.
let derivedInputs = null;
let derivedResult = null;
function derive(state) {
  const inputs = [state.convs, state.profiles, state.presence, state.now, state.self];
  if (derivedInputs && inputs.every((v, i) => v === derivedInputs[i])) return derivedResult;
  const me = state.self?.id;
  const conversations = state.convs
    .map((conv) => {
      const peer = conv.type === 'dm' ? state.profiles[conv.peerId] ?? placeholder(conv.peerId) : null;
      const onlineCount = conv.members.filter((id) => id !== me && isOnline(state, id)).length;
      return {
        ...conv,
        peer,
        memberProfiles: conv.members.map((id) => state.profiles[id] ?? placeholder(id)),
        title: conv.type === 'group' ? conv.title : peer.displayName,
        avatarUrl: conv.type === 'group' ? conv.avatarUrl : peer.avatarUrl,
        online: conv.type === 'dm' ? isOnline(state, conv.peerId) : onlineCount > 0,
        onlineCount,
      };
    })
    .sort((a, b) => (Date.parse(b.lastMessage?.createdAt ?? b.createdAt) || 0) - (Date.parse(a.lastMessage?.createdAt ?? a.createdAt) || 0));
  const convById = Object.fromEntries(conversations.map((c) => [c.id, c]));
  derivedInputs = inputs;
  derivedResult = { conversations, convById };
  return derivedResult;
}

function commit(patch) {
  app.set((state) => {
    const next = typeof patch === 'function' ? patch(state) : patch;
    return { ...next, ...derive({ ...state, ...next }) };
  });
}

export function toast(text, kind = 'info') {
  const id = ++toastSeq;
  commit((s) => ({ toasts: [...s.toasts, { id, text, kind }] }));
  setTimeout(() => commit((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4000);
}

// ---------- навигация (стек экранов + history для кнопки «Назад») ----------

function writeNav(stack, replace) {
  const state = { ax: 'nav', depth: stack.length };
  if (replace) history.replaceState(state, '');
  else history.pushState(state, '');
}

function setNav(stack, replace = false) {
  writeNav(stack, replace);
  commit({ nav: stack });
}

export function navPush(entry) {
  setNav([...app.get().nav, entry]);
}

export function navOpenChat(conversationId) {
  const nav = app.get().nav;
  const top = nav[nav.length - 1];
  const entry = { name: 'chat', conversationId };
  // Из «Нового чата» переписка заменяет его: «Назад» ведёт сразу к списку.
  const replace = top.name === 'chat' || top.name === 'new-chat';
  setNav(replace ? [...nav.slice(0, -1), entry] : [...nav, entry], replace);
}

export function openInfo(conversationId) {
  navPush({ name: 'info', conversationId });
}

export function navBack() {
  if (app.get().nav.length > 1) history.back();
}

/** Возвращает к списку чатов, закрывая все открытые экраны и попапы. */
export function navHome() {
  const steps = app.get().nav.length - 1 + modalCount();
  forgetModals();
  commit({ nav: [ROOT] });
  if (steps > 0) history.go(-steps);
}

function handleBack(event) {
  const depth = event.state?.ax === 'nav' ? event.state.depth : 1;
  const nav = app.get().nav;
  if (depth < nav.length) commit({ nav: nav.slice(0, Math.max(1, depth)) });
}

// ---------- профили ----------

async function ensureProfiles(ids) {
  const known = app.get().profiles;
  const missing = [...new Set(ids.filter(Boolean))].filter((id) => !known[id]);
  if (!missing.length) return {};
  const profiles = await backend.getProfiles(missing);
  return { profiles: { ...app.get().profiles, ...Object.fromEntries(profiles.map((p) => [p.id, p])) } };
}

export function openProfile(userId) {
  ensureProfiles([userId]).then((patch) => commit(patch)).catch(() => {});
  navPush({ name: 'profile', userId });
}

export async function searchUsers(query) {
  const list = await backend.searchUsers(query);
  commit({ profiles: { ...app.get().profiles, ...Object.fromEntries(list.map((p) => [p.id, p])) } });
  return list;
}

export async function updateProfile(patch) {
  try {
    const profile = await backend.updateProfile(patch);
    commit({ self: profile, profiles: { ...app.get().profiles, [profile.id]: profile } });
    return profile;
  } catch (err) {
    toast(err.message, 'error');
    return null;
  }
}

// ---------- чаты ----------

function patchMessages(messages, conversationId, fn) {
  const entry = messages[conversationId] ?? { list: [], loading: false, ready: false, hasMore: false, error: null };
  return { ...messages, [conversationId]: fn(entry) };
}

const sameReactions = (a = {}, b = {}) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => (a[k].length === b[k]?.length) && a[k].every((u) => b[k].includes(u)));
};

function sameMessage(a, b) {
  if (a === b) return true;
  return a.id === b.id && a.deleted === b.deleted && a.body === b.body && a.pending === b.pending
    && a.failed === b.failed && a.mediaUrl === b.mediaUrl && sameReactions(a.reactions, b.reactions);
}

/** Вставляет сообщение по времени либо обновляет существующее с тем же id. */
function upsert(list, msg) {
  const index = list.findIndex((m) => m.id === msg.id);
  if (index >= 0) {
    if (sameMessage(list[index], msg)) return list;
    const next = list.slice();
    next[index] = { ...list[index], ...msg, pending: false };
    return next;
  }
  if (!list.length || list[list.length - 1].createdAt <= msg.createdAt) return [...list, msg];
  const next = [...list];
  let pos = next.length;
  while (pos > 0 && next[pos - 1].createdAt > msg.createdAt) pos -= 1;
  next.splice(pos, 0, msg);
  return next;
}

export function withMessage(conversationId, messageId, fn) {
  return (state) => ({
    convs: state.convs.map((c) => (c.id === conversationId && c.lastMessage?.id === messageId ? { ...c, lastMessage: fn(c.lastMessage) } : c)),
    messages: state.messages[conversationId]
      ? patchMessages(state.messages, conversationId, (e) => ({ ...e, list: e.list.map((m) => (m.id === messageId ? fn(m) : m)) }))
      : state.messages,
  });
}

function knownSet(conversationId) {
  let set = knownIds.get(conversationId);
  if (!set) {
    set = new Set();
    knownIds.set(conversationId, set);
  }
  return set;
}

function handleMessage(msg) {
  const state = app.get();
  const conv = state.convs.find((c) => c.id === msg.conversationId);
  if (!conv) {
    queueRefresh();
    return;
  }
  const isNew = !knownSet(msg.conversationId).has(msg.id);
  if (isNew) knownSet(msg.conversationId).add(msg.id);
  const mine = msg.senderId === selfId();
  const readAt = Date.parse(conv.memberInfo?.[selfId()]?.lastReadAt ?? '') || 0;
  const countsUnread = isNew && !mine && !msg.deleted && Date.parse(msg.createdAt) > readAt;
  commit((s) => ({
    convs: s.convs.map((c) => {
      if (c.id !== msg.conversationId) return c;
      const keepLast = c.lastMessage && Date.parse(c.lastMessage.createdAt) > Date.parse(msg.createdAt);
      return { ...c, lastMessage: keepLast ? c.lastMessage : msg, unread: c.unread + (countsUnread ? 1 : 0) };
    }),
    messages: s.messages[msg.conversationId]
      ? patchMessages(s.messages, msg.conversationId, (e) => ({ ...e, list: upsert(e.list, msg) }))
      : s.messages,
  }));
}

export function queueRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refreshConversations(), 120);
}

export async function refreshConversations() {
  if (!backend) return;
  if (refreshing) {
    refreshQueued = true;
    return;
  }
  refreshing = true;
  try {
    const convs = await backend.listConversations();
    const summary = await backend.summarize(convs.map((c) => c.id));
    const profiles = await ensureProfiles(convs.flatMap((c) => c.members));
    commit(() => ({
      convs: convs.map((c) => ({ ...c, ...(summary[c.id] ?? { lastMessage: null, unread: 0 }) })),
      ...profiles,
    }));
  } catch (err) {
    toast(`Не удалось загрузить чаты: ${err.message}`, 'error');
  } finally {
    refreshing = false;
    if (refreshQueued) {
      refreshQueued = false;
      refreshConversations();
    }
  }
}

export async function loadMessages(conversationId, { more = false } = {}) {
  const state = app.get();
  const entry = state.messages[conversationId];
  if (!state.convById[conversationId] || entry?.loading || (entry?.ready && !more) || (more && !entry?.hasMore)) return;
  commit({ messages: patchMessages(state.messages, conversationId, (e) => ({ ...e, loading: true, error: null })) });
  try {
    const before = more ? entry?.list?.[0]?.createdAt : undefined;
    const batch = await backend.loadMessages(conversationId, { before, limit: LIMITS.messagesPage });
    const known = knownSet(conversationId);
    batch.forEach((m) => known.add(m.id));
    commit((s) => ({
      messages: patchMessages(s.messages, conversationId, (e) => {
        let list = e.list;
        for (const m of batch) list = upsert(list, m);
        return { list, loading: false, ready: true, hasMore: batch.length >= LIMITS.messagesPage };
      }),
    }));
  } catch (err) {
    commit((s) => ({ messages: patchMessages(s.messages, conversationId, (e) => ({ ...e, loading: false, error: err.message })) }));
  }
}

export async function sendMessage(conversationId, payload) {
  const state = app.get();
  if (!state.convById[conversationId] || !backend) return;
  const temp = {
    id: `tmp-${++tempSeq}`,
    conversationId,
    senderId: selfId(),
    type: payload.type,
    body: payload.body ?? '',
    mediaUrl: payload.blob ? URL.createObjectURL(payload.blob) : null,
    tempMedia: !!payload.blob,
    mimeType: payload.mimeType ?? null,
    meta: payload.meta ?? {},
    stickerId: payload.stickerId ?? null,
    createdAt: new Date().toISOString(),
    deleted: false,
    reactions: {},
    pending: true,
    payload,
  };
  commit((s) => ({
    convs: s.convs.map((c) => (c.id === conversationId ? { ...c, lastMessage: temp } : c)),
    messages: s.messages[conversationId]
      ? patchMessages(s.messages, conversationId, (e) => ({ ...e, list: [...e.list, temp] }))
      : s.messages,
  }));
  try {
    const saved = await backend.sendMessage(conversationId, payload);
    knownSet(conversationId).add(saved.id);
    commit((s) => ({
      convs: s.convs.map((c) => (c.id === conversationId && c.lastMessage?.id === temp.id ? { ...c, lastMessage: saved } : c)),
      messages: patchMessages(s.messages, conversationId, (e) => ({
        ...e,
        list: e.list.map((m) => (m.id === temp.id ? saved : m)),
      })),
    }));
  } catch (err) {
    commit((s) => ({
      messages: patchMessages(s.messages, conversationId, (e) => ({
        ...e,
        list: e.list.map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true, error: err.message } : m)),
      })),
    }));
    toast(err.message, 'error');
  }
}

export async function retryMessage(conversationId, tempId) {
  const msg = app.get().messages[conversationId]?.list.find((m) => m.id === tempId);
  if (!msg?.failed || !msg.payload) return;
  if (msg.tempMedia) URL.revokeObjectURL(msg.mediaUrl);
  commit((s) => ({ messages: patchMessages(s.messages, conversationId, (e) => ({ ...e, list: e.list.filter((m) => m.id !== tempId) })) }));
  sendMessage(conversationId, msg.payload);
}

export async function deleteMessage(conversationId, messageId) {
  const original = app.get().messages[conversationId]?.list.find((m) => m.id === messageId);
  if (!original || original.deleted || original.pending || !backend) return;
  const removed = { ...original, deleted: true, body: '', mediaUrl: null, mimeType: null, meta: {}, stickerId: null, reactions: {} };
  commit(withMessage(conversationId, messageId, () => removed));
  try {
    const saved = await backend.deleteMessage(conversationId, messageId);
    commit(withMessage(conversationId, messageId, (m) => (m.deleted ? { ...m, ...saved } : m)));
  } catch (err) {
    commit(withMessage(conversationId, messageId, (m) => (m.deleted ? original : m)));
    toast(err.message, 'error');
  }
}

function applyReaction({ conversationId, messageId, emoji, userId, active }) {
  const patch = (m) => {
    if (m.id !== messageId || m.deleted) return m;
    const reactions = { ...(m.reactions ?? {}) };
    const users = new Set(reactions[emoji] ?? []);
    if (active) users.add(userId);
    else users.delete(userId);
    if (users.size) reactions[emoji] = [...users];
    else delete reactions[emoji];
    return { ...m, reactions };
  };
  commit((s) => ({
    convs: s.convs.map((c) => (c.id === conversationId && c.lastMessage?.id === messageId ? { ...c, lastMessage: patch(c.lastMessage) } : c)),
    messages: Object.fromEntries(Object.entries(s.messages).map(([id, e]) => [
      id,
      (conversationId === null || id === conversationId) && e.list.some((m) => m.id === messageId) ? { ...e, list: e.list.map(patch) } : e,
    ])),
  }));
}

export async function toggleReaction(conversationId, messageId, emoji) {
  const msg = app.get().messages[conversationId]?.list.find((m) => m.id === messageId);
  if (!msg || msg.deleted || msg.pending || msg.failed || !backend) return;
  const reactions = { ...(msg.reactions ?? {}) };
  const users = new Set(reactions[emoji] ?? []);
  if (users.has(selfId())) users.delete(selfId());
  else users.add(selfId());
  if (users.size) reactions[emoji] = [...users];
  else delete reactions[emoji];
  const next = { ...msg, reactions };
  commit(withMessage(conversationId, messageId, () => next));
  try {
    await backend.toggleReaction(conversationId, messageId, emoji);
  } catch (err) {
    commit(withMessage(conversationId, messageId, (m) => (m.reactions === reactions ? msg : m)));
    toast(err.message, 'error');
  }
}

export async function markRead(conversationId) {
  const state = app.get();
  const conv = state.convs.find((c) => c.id === conversationId);
  const info = conv?.memberInfo?.[selfId()];
  const last = conv?.lastMessage;
  if (!conv || !info || !last || !backend) return;
  if (!conv.unread && Date.parse(last.createdAt) <= Date.parse(info.lastReadAt)) return;
  const readAt = new Date().toISOString();
  commit((s) => ({
    convs: s.convs.map((c) => (c.id === conversationId ? { ...c, unread: 0, memberInfo: { ...c.memberInfo, [selfId()]: { ...c.memberInfo[selfId()], lastReadAt: readAt } } } : c)),
  }));
  try {
    await backend.markRead(conversationId);
  } catch (err) {
    toast(`Не удалось отметить чат прочитанным: ${err.message}`, 'error');
  }
}

async function run(action) {
  if (!backend) return null;
  try {
    const result = await action();
    await refreshConversations();
    return result;
  } catch (err) {
    toast(err.message, 'error');
    return null;
  }
}

export const startDirect = (userId) => run(() => backend.startDirect(userId));
export const createGroup = (input) => run(() => backend.createGroup(input));
export const updateGroup = (id, patch) => run(() => backend.updateGroup(id, patch));
export const addMembers = (id, userIds) => run(() => backend.addMembers(id, userIds));
export const removeMember = (id, userId) => run(() => backend.removeMember(id, userId));

export function isUserOnline(userId) {
  return isOnline(app.get(), userId);
}

/** Статус присутствия пользователя для экранов: «в сети» и время последнего визита. */
export function useSeen(profile) {
  const id = profile?.id;
  const presenceAt = app.useStore((s) => (id ? s.presence[id] : undefined));
  const now = app.useStore((s) => s.now);
  const seenAt = presenceAt ?? profile?.lastSeenAt ?? null;
  return { online: !!presenceAt && now - Date.parse(presenceAt) < ONLINE_WINDOW_MS, seenAt };
}

export function lastSeenAt(profile) {
  return app.get().presence[profile.id] ?? profile.lastSeenAt ?? null;
}

// ---------- события бэкенда ----------

const handlers = {
  onMessage: (msg) => handleMessage(msg),
  onConversationsChanged: () => queueRefresh(),
  onReaction: (event) => applyReaction(event),
  onProfile: (profile) => {
    if (!profile) return;
    commit((s) => {
      const merged = { ...s.profiles[profile.id], ...profile };
      return { profiles: { ...s.profiles, [profile.id]: merged }, self: s.self?.id === profile.id ? merged : s.self };
    });
  },
  onPresence: (userId, at) => {
    if (app.get().presence[userId] === at) return;
    commit({ presence: { ...app.get().presence, [userId]: at } });
  },
};

async function enter(profile) {
  knownIds.clear();
  derivedInputs = null;
  commit({ status: 'authenticated', self: profile, profiles: { [profile.id]: profile }, convs: [], messages: {}, presence: {}, nav: [ROOT] });
  writeNav([ROOT], true);
  unsubscribe?.();
  unsubscribe = backend.subscribe(handlers);
  await refreshConversations();
}

// ---------- сессия ----------

export async function boot() {
  app.set({ settings: loadSettings() });
  resetHistoryState();
  onBack(handleBack);
  setInterval(() => commit({ now: Date.now() }), 10_000);
  try {
    backend = await createBackend(app.get().settings);
    const profile = await backend.init();
    if (profile) await enter(profile);
    else app.set({ status: 'anonymous' });
  } catch (err) {
    toast(`Не удалось запустить приложение: ${err.message}`, 'error');
    app.set({ status: 'anonymous' });
  }
}

export async function signUp(input) {
  const result = await backend.signUp(input);
  if (!result.needsEmailConfirmation) await enter(result.profile);
  return result;
}

export async function signIn(input) {
  await enter(await backend.signIn(input));
}

export async function signOut() {
  unsubscribe?.();
  unsubscribe = null;
  await backend.signOut();
  knownIds.clear();
  derivedInputs = null;
  commit({ status: 'anonymous', self: null, profiles: {}, convs: [], messages: {}, presence: {}, nav: [ROOT] });
}

export function activeEntry(state) {
  return state.nav[state.nav.length - 1];
}

/** Верхний экран левой колонки (список чатов, поиск, настройки, профиль) на широких экранах. */
export function leftEntry(state) {
  for (let i = state.nav.length - 1; i >= 0; i -= 1) {
    if (state.nav[i].name !== 'chat' && state.nav[i].name !== 'info') return state.nav[i];
  }
  return ROOT;
}
