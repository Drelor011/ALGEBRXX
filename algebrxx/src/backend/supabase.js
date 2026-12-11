// Режим Supabase: Auth (email + пароль), Postgres через PostgREST, Realtime
// (postgres_changes + presence) и Storage (аватары и вложения). Все проверки
// доступа выполняются на сервере политиками RLS из supabase/schema.sql; клиент
// работает только с анонимным ключом, который вводит пользователь.
import { createClient } from '@supabase/supabase-js';
import { LIMITS } from '../lib/config';
import { uid } from '../lib/util';
import {
  validateUsername, validateDisplayName, validatePassword, validateEmail, validateAbout, validateAccentColor, validateGroupTitle,
  validateMessagePayload, validateReaction,
} from './validate';

const MEDIA_BUCKET = 'media';
const AVATARS_BUCKET = 'avatars';
const SIGNED_URL_TTL = 7 * 24 * 3600;
const HEARTBEAT_MS = 60_000;
const PRESENCE_REFRESH_MS = 10_000;
const AUDIO_EXT = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' };

function normalizeSettings(settings) {
  const url = String(settings?.supabaseUrl ?? '').trim().replace(/\/+$/, '');
  const key = String(settings?.supabaseAnonKey ?? '').trim();
  if (!url) throw new Error('Введите адрес проекта Supabase');
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/i.test(url)) throw new Error('Адрес проекта должен выглядеть так: https://xxxx.supabase.co');
  if (!key) throw new Error('Введите anon-ключ (publishable key) проекта');
  return { url, key };
}

// Ошибки PostgREST приходят на английском с техническими кодами — переводим частые.
function dbError(fallback, error) {
  if (!error) return new Error(fallback);
  if (error.code === '42501' || /row-level security/i.test(error.message)) return new Error('Действие запрещено правилами доступа');
  if (error.code === '23505') return new Error('Такое значение уже занято');
  if (error.code === '42P01') return new Error('Таблицы не созданы: выполните supabase/schema.sql в SQL Editor');
  return new Error(`${fallback}: ${error.message}`);
}

function authError(error) {
  const text = error?.message ?? '';
  if (/already registered/i.test(text)) return new Error('Этот email уже зарегистрирован');
  if (/invalid login credentials/i.test(text)) return new Error('Неверный email или пароль');
  if (/email not confirmed/i.test(text)) return new Error('Email не подтверждён: проверьте почту');
  if (/rate limit/i.test(text)) return new Error('Слишком много попыток. Подождите немного');
  return new Error(text || 'Действие с аккаунтом не удалось');
}

const memberFields = 'conversation_id, user_id, added_by, last_read_at, joined_at';

export function createSupabaseBackend(rawSettings) {
  const settings = normalizeSettings(rawSettings);
  const supabase = createClient(settings.url, settings.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  let me = null;
  let handlers = null;
  let changesChannel = null;
  let heartbeatTimer = null;
  let presenceTimer = null;
  const presenceChannels = new Map();
  const presentIds = new Set();
  const ownRecent = new Map();
  const signedCache = new Map();
  const conversationOf = new Map();
  const myLastRead = new Map();

  // ---------- преобразование строк БД в модели приложения ----------

  const mapProfile = (row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    avatarUrl: row.avatar_url || null,
    about: row.about || '',
    accentColor: row.accent_color || null,
    lastSeenAt: row.last_seen_at ?? null,
    email: null,
  });

  const mapConversation = (row, memberRows) => {
    const members = memberRows.map((m) => m.user_id);
    const memberInfo = Object.fromEntries(memberRows.map((m) => [
      m.user_id, { addedBy: m.added_by ?? null, lastReadAt: m.last_read_at, joinedAt: m.joined_at },
    ]));
    return {
      id: row.id,
      type: row.type,
      title: row.title || '',
      avatarUrl: row.avatar_url || null,
      createdBy: row.created_by ?? null,
      createdAt: row.created_at,
      members,
      memberInfo,
      peerId: row.type === 'dm' ? members.find((id) => id !== me.id) ?? null : null,
    };
  };

  const mapMessage = (row) => ({
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    type: row.type,
    body: row.deleted ? '' : row.body ?? '',
    mediaUrl: null,
    mimeType: row.deleted ? null : row.mime_type ?? null,
    meta: row.deleted ? {} : row.meta ?? {},
    stickerId: row.type === 'sticker' && !row.deleted ? row.body : null,
    createdAt: row.created_at,
    deleted: !!row.deleted,
    reactions: {},
  });

  // Вложения лежат в приватном бакете: адреса выдаются подписанными ссылками.
  async function signPaths(paths) {
    const missing = [...new Set(paths.filter((p) => !signedCache.has(p)))];
    if (missing.length) {
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(missing, SIGNED_URL_TTL);
      if (error) throw dbError('Не удалось получить доступ к вложению', error);
      for (const item of data ?? []) {
        if (!item?.signedUrl) continue;
        const full = item.signedUrl.startsWith('/') ? `${settings.url}/storage/v1${item.signedUrl}` : item.signedUrl;
        signedCache.set(item.path, full);
      }
    }
    return paths.map((p) => signedCache.get(p) ?? null);
  }

  async function decorateMessages(rows) {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const { data: reactionRows, error } = await supabase.from('reactions').select('message_id, emoji, user_id').in('message_id', ids);
    if (error) throw dbError('Не удалось загрузить реакции', error);
    const grouped = {};
    for (const r of reactionRows ?? []) {
      grouped[r.message_id] ??= {};
      (grouped[r.message_id][r.emoji] ??= []).push(r.user_id);
    }
    rows.forEach((row) => conversationOf.set(row.id, row.conversation_id));
    const messages = rows.map((row) => ({ ...mapMessage(row), reactions: grouped[row.id] ?? {} }));
    const mediaPaths = rows.map((r) => (r.deleted ? null : r.media_url));
    const urls = await signPaths(mediaPaths.filter(Boolean));
    let cursor = 0;
    return messages.map((msg, i) => {
      if (!mediaPaths[i]) return msg;
      const url = urls[cursor];
      cursor += 1;
      return { ...msg, mediaUrl: url };
    });
  }

  async function fetchConversation(id) {
    const [conv, members] = await Promise.all([
      supabase.from('conversations').select('*').eq('id', id).maybeSingle(),
      supabase.from('conversation_members').select(memberFields).eq('conversation_id', id),
    ]);
    if (conv.error) throw dbError('Не удалось загрузить чат', conv.error);
    if (members.error) throw dbError('Не удалось загрузить участников', members.error);
    if (!conv.data) throw new Error('Чат не найден');
    return mapConversation(conv.data, members.data ?? []);
  }

  async function rememberReadTimes(memberRows) {
    for (const m of memberRows) if (m.user_id === me.id) myLastRead.set(m.conversation_id, m.last_read_at);
  }

  // ---------- файлы ----------

  async function uploadAvatar(blob) {
    const path = `${me.id}/${uid()}.jpg`;
    const { error } = await supabase.storage.from(AVATARS_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw dbError('Не удалось загрузить аватар', error);
    return supabase.storage.from(AVATARS_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function uploadMedia(conversationId, blob, ext) {
    const path = `${conversationId}/${uid()}.${ext}`;
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: blob.type || 'application/octet-stream', upsert: false });
    if (error) throw dbError('Не удалось загрузить файл', error);
    return path;
  }

  // ---------- realtime ----------

  async function emitMessage(row) {
    if (!row?.id || !handlers) return;
    const cached = ownRecent.get(row.id);
    if (cached && !row.deleted) {
      handlers.onMessage(cached);
      return;
    }
    const [msg] = await decorateMessages([row]);
    if (msg) handlers.onMessage(msg);
  }

  function onPresenceSync() {
    if (!handlers) return;
      const seen = new Set();
      const stamp = new Date().toISOString();
      for (const ch of presenceChannels.values()) {
        for (const userId of Object.keys(ch.presenceState())) seen.add(userId);
      }
      for (const userId of presentIds) if (!seen.has(userId)) handlers.onPresence(userId, null);
      // Метка обновляется регулярно: без этого статус «в сети» устаревает через 15 секунд.
      seen.forEach((userId) => handlers.onPresence(userId, stamp));
      presentIds.clear();
      seen.forEach((id) => presentIds.add(id));
    }

  function syncPresenceChannels(conversations) {
    const wanted = new Map(conversations.map((c) => [c.id, c]));
    for (const [id, ch] of presenceChannels) {
      if (!wanted.has(id)) {
        supabase.removeChannel(ch);
        presenceChannels.delete(id);
      }
    }
    for (const id of wanted.keys()) {
      if (presenceChannels.has(id)) continue;
      const ch = supabase.channel(`presence:${id}`, { config: { presence: { key: me.id } } });
      ch.on('presence', { event: 'sync' }, onPresenceSync)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') ch.track({ online_at: new Date().toISOString() });
        });
      presenceChannels.set(id, ch);
    }
  }

  const writeHeartbeat = () => {
    if (!me) return;
    supabase.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', me.id).then(({ error }) => {
      if (error) console.warn('ALGEBRXX: отметка «в сети»', error.message);
    });
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') writeHeartbeat();
  };

  async function initSession(user) {
    const { data: row, error: profileError } = await supabase.from('profiles').select('*').eq('id', me.id).maybeSingle();
    if (profileError) throw dbError('Не удалось загрузить профиль', profileError);
    if (row) return mapProfile(row);
    // Строка профиля отсутствует только если триггер регистрации не установлен — создаём её сами.
    const meta = user.user_metadata ?? {};
    const username = String(meta.username ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
    const { data: created, error: createError } = await supabase.from('profiles').insert({
      id: me.id,
      username: /^[a-z0-9_]{3,24}$/.test(username) ? username : `user_${me.id.slice(0, 8)}`,
      display_name: String(meta.display_name ?? '').slice(0, LIMITS.displayNameMax),
    }).select('*').single();
    if (createError) throw dbError('Профиль недоступен', createError);
    return mapProfile(created);
  }

  return {
    mode: 'supabase',

    async init() {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw authError(error);
      if (!data.session?.user) return null;
      me = { id: data.session.user.id };
      return initSession(data.session.user);
    },

    async signUp({ email, username, displayName, password }) {
      const options = {
        data: { username: validateUsername(username), display_name: validateDisplayName(displayName) },
      };
      const { data, error } = await supabase.auth.signUp({ email: validateEmail(email), password: validatePassword(password), options });
      if (error) throw authError(error);
      if (!data.session) return { profile: null, needsEmailConfirmation: true };
      me = { id: data.session.user.id };
      return { profile: await initSession(data.session.user) };
    },

    async signIn({ identifier, password }) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: validateEmail(identifier), password: String(password ?? '') });
      if (error) throw authError(error);
      me = { id: data.session.user.id };
      return initSession(data.session.user);
    },

    async signOut() {
      const { error } = await supabase.auth.signOut();
      if (error) throw authError(error);
      me = null;
    },

    async getProfile(id) {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
      if (error) throw dbError('Не удалось загрузить профиль', error);
      return data ? mapProfile(data) : null;
    },

    async getProfiles(ids) {
      if (!ids.length) return [];
      const { data, error } = await supabase.from('profiles').select('*').in('id', ids);
      if (error) throw dbError('Не удалось загрузить профили', error);
      return data.map(mapProfile);
    },

    async searchUsers(query) {
      const clean = String(query ?? '').replace(/["%,()]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) return [];
      const pattern = `"%${clean}%"`;
      const { data, error } = await supabase.from('profiles')
        .select('*')
        .neq('id', me.id)
        .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
        .order('username')
        .limit(LIMITS.searchResults);
      if (error) throw dbError('Поиск не удался', error);
      return data.map(mapProfile);
    },

    async updateProfile({ displayName, username, about, accentColor, avatarBlob } = {}) {
      const row = {};
      if (displayName !== undefined) row.display_name = validateDisplayName(displayName);
      if (username !== undefined) row.username = validateUsername(username);
      if (about !== undefined) row.about = validateAbout(about);
      if (accentColor !== undefined) row.accent_color = validateAccentColor(accentColor);
      if (avatarBlob === undefined) {
        // аватар не меняется
      } else if (avatarBlob) {
        row.avatar_url = await uploadAvatar(avatarBlob);
      } else {
        row.avatar_url = null;
      }
      const { data, error } = await supabase.from('profiles').update(row).eq('id', me.id).select('*').single();
      if (error) throw dbError('Не удалось сохранить профиль', error);
      return mapProfile(data);
    },

    async listConversations() {
      const { data: mine, error } = await supabase.from('conversation_members').select(memberFields).eq('user_id', me.id);
      if (error) throw dbError('Не удалось загрузить чаты', error);
      if (!mine.length) return [];
      rememberReadTimes(mine);
      const ids = mine.map((m) => m.conversation_id);
      const [members, rows] = await Promise.all([
        supabase.from('conversation_members').select(memberFields).in('conversation_id', ids),
        supabase.from('conversations').select('*').in('id', ids),
      ]);
      if (members.error) throw dbError('Не удалось загрузить участников', members.error);
      if (rows.error) throw dbError('Не удалось загрузить чаты', rows.error);
      const conversations = rows.data.map((row) => mapConversation(row, (members.data ?? []).filter((m) => m.conversation_id === row.id)));
      syncPresenceChannels(conversations);
      return conversations;
    },

    async summarize(ids) {
      const out = {};
      for (const id of ids) {
        const readAt = myLastRead.get(id);
        const [last, unread] = await Promise.all([
          supabase.from('messages').select('*').eq('conversation_id', id).order('created_at', { ascending: false }).limit(1),
          readAt
            ? supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', id).eq('deleted', false).neq('sender_id', me.id).gt('created_at', readAt)
            : Promise.resolve({ count: 0, error: null }),
        ]);
        if (last.error) throw dbError('Не удалось загрузить сообщения', last.error);
        if (unread.error) throw dbError('Не удалось сосчитать непрочитанные', unread.error);
        const [msg] = last.data.length ? await decorateMessages(last.data) : [null];
        out[id] = { lastMessage: msg, unread: unread.count ?? 0 };
      }
      return out;
    },

    async startDirect(userId) {
      const { data, error } = await supabase.rpc('start_dm', { target_id: userId });
      if (error) throw dbError('Не удалось создать чат', error);
      return fetchConversation(data);
    },

    async createGroup({ title, memberIds, avatarBlob = null }) {
      const name = validateGroupTitle(title);
      const avatarUrl = avatarBlob ? await uploadAvatar(avatarBlob) : null;
      const { data, error } = await supabase.rpc('create_group', { p_title: name, p_member_ids: [...new Set(memberIds)], p_avatar_url: avatarUrl });
      if (error) throw dbError('Не удалось создать группу', error);
      return fetchConversation(data);
    },

    async updateGroup(id, { title, avatarBlob } = {}) {
      if (!title && avatarBlob === undefined) return fetchConversation(id);
      const row = {};
      if (title !== undefined) row.title = validateGroupTitle(title);
      if (avatarBlob !== undefined) row.avatar_url = avatarBlob ? await uploadAvatar(avatarBlob) : null;
      const { error } = await supabase.from('conversations').update(row).eq('id', id);
      if (error) throw dbError('Не удалось изменить группу', error);
      return fetchConversation(id);
    },

    async addMembers(id, userIds) {
      const rows = [...new Set(userIds)].map((userId) => ({ conversation_id: id, user_id: userId, added_by: me.id }));
      const { error } = await supabase.from('conversation_members').insert(rows);
      if (error) throw dbError('Не удалось добавить участников', error);
    },

    async removeMember(id, userId) {
      const { data, error } = await supabase.from('conversation_members').delete().eq('conversation_id', id).eq('user_id', userId).select('user_id');
      if (error) throw dbError('Не удалось удалить участника', error);
      // При запрете политикой строка просто не удаляется — сообщаем об этом явно.
      if (!data?.length) throw new Error('Удалять участников может только создатель группы');
    },

    async loadMessages(conversationId, { before, limit = LIMITS.messagesPage } = {}) {
      let query = supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(limit);
      if (before) query = query.lt('created_at', before);
      const { data, error } = await query;
      if (error) throw dbError('Не удалось загрузить сообщения', error);
      return decorateMessages(data.reverse());
    },

    async sendMessage(conversationId, payload) {
      const clean = validateMessagePayload(payload);
      let mediaPath = null;
      let localUrl = null;
      if (clean.blob) {
        mediaPath = await uploadMedia(conversationId, clean.blob, clean.type === 'image' ? 'jpg' : AUDIO_EXT[clean.blob.type] ?? 'bin');
        localUrl = URL.createObjectURL(clean.blob);
      }
      const row = {
        conversation_id: conversationId,
        sender_id: me.id,
        type: clean.type,
        body: clean.type === 'sticker' ? clean.stickerId : clean.body,
        media_url: mediaPath,
        mime_type: clean.blob?.type ?? null,
        meta: clean.meta ?? {},
      };
      const { data, error } = await supabase.from('messages').insert(row).select('*').single();
      if (error) throw dbError('Не удалось отправить сообщение', error);
      conversationOf.set(data.id, conversationId);
      const msg = { ...mapMessage(data), mediaUrl: localUrl };
      ownRecent.set(data.id, msg);
      if (ownRecent.size > 200) ownRecent.delete(ownRecent.keys().next().value);
      return msg;
    },

    async deleteMessage(conversationId, messageId) {
      const { data, error } = await supabase.from('messages')
        .update({ deleted: true, body: '', media_url: null, mime_type: null, meta: {} })
        .eq('id', messageId)
        .eq('sender_id', me.id)
        .select('*')
        .maybeSingle();
      if (error) throw dbError('Не удалось удалить сообщение', error);
      if (!data) throw new Error('Удалять можно только свои сообщения');
      return mapMessage(data);
    },

    async toggleReaction(conversationId, messageId, emoji) {
      const value = validateReaction(emoji);
      const match = () => supabase.from('reactions').select('message_id').eq('message_id', messageId).eq('user_id', me.id).eq('emoji', value);
      const { data: existing, error: lookupError } = await match().maybeSingle();
      if (lookupError) throw dbError('Не удалось поставить реакцию', lookupError);
      const result = existing
        ? await match().delete()
        : await supabase.from('reactions').insert({ message_id: messageId, user_id: me.id, emoji: value });
      if (result.error) throw dbError('Не удалось поставить реакцию', result.error);
    },

    async markRead(conversationId) {
      const { error } = await supabase.rpc('mark_read', { p_conversation_id: conversationId });
      if (error) throw dbError('Не удалось отметить чат прочитанным', error);
    },

    subscribe(next) {
      handlers = next;
      const table = (name) => ({ schema: 'public', table: name });
      changesChannel = supabase.channel(`changes:${me.id}`)
        .on('postgres_changes', { event: 'INSERT', ...table('messages') }, (p) => emitMessage(p.new))
        .on('postgres_changes', { event: 'UPDATE', ...table('messages') }, (p) => emitMessage(p.new))
        .on('postgres_changes', { event: 'INSERT', ...table('reactions') }, (p) => next.onReaction({
          conversationId: conversationOf.get(p.new.message_id) ?? null, messageId: p.new.message_id, emoji: p.new.emoji, userId: p.new.user_id, active: true,
        }))
        .on('postgres_changes', { event: 'DELETE', ...table('reactions') }, (p) => next.onReaction({
          conversationId: null, messageId: p.old.message_id, emoji: p.old.emoji, userId: p.old.user_id, active: false,
        }))
        .on('postgres_changes', { event: '*', ...table('conversations') }, () => next.onConversationsChanged())
        .on('postgres_changes', { event: '*', ...table('conversation_members') }, () => next.onConversationsChanged())
        .subscribe();

      writeHeartbeat();
      heartbeatTimer = setInterval(writeHeartbeat, HEARTBEAT_MS);
      presenceTimer = setInterval(onPresenceSync, PRESENCE_REFRESH_MS);
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        handlers = null;
        clearInterval(heartbeatTimer);
        clearInterval(presenceTimer);
        document.removeEventListener('visibilitychange', onVisible);
        supabase.removeAllChannels();
        presenceChannels.clear();
        presentIds.clear();
      };
    },
  };
}

/** Проверяет адрес и ключ до сохранения настроек: таблицы схемы должны существовать. */
export async function probe(rawSettings) {
  const settings = normalizeSettings(rawSettings);
  const client = createClient(settings.url, settings.key, { auth: { persistSession: false, detectSessionInUrl: false } });
  const { error } = await client.from('profiles').select('id').limit(1);
  if (error) {
    if (error.code === '42P01') throw new Error('Подключение работает, но схема не установлена: выполните supabase/schema.sql в SQL Editor');
    throw new Error(`Supabase недоступен: ${error.message}`);
  }
  return true;
}
