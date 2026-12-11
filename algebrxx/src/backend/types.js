// Общий контракт бэкенда. Реализации — local.js (IndexedDB + BroadcastChannel)
// и supabase.js (Auth, Postgres, Realtime, Storage). Экраны и стор работают
// только с этими функциями и моделями и не знают, где лежат данные.

/**
 * @typedef {Object} Profile
 * @property {string} id
 * @property {string} username        латиница, цифры и подчёркивание
 * @property {string} displayName
 * @property {string|null} avatarUrl
 * @property {string} about
 * @property {string|null} accentColor  личный цвет профиля из палитры ACCENT_COLORS
 * @property {string|null} lastSeenAt
 * @property {string|null} email       только в режиме Supabase
 *
 * @typedef {Object} Conversation
 * @property {string} id
 * @property {'dm'|'group'} type
 * @property {string} title            пусто для личных чатов
 * @property {string|null} avatarUrl
 * @property {string} createdBy
 * @property {string} createdAt
 * @property {string[]} members        идентификаторы участников
 * @property {Object<string, { addedBy: string|null, lastReadAt: string, joinedAt: string }>} memberInfo
 * @property {string|null} peerId      собеседник в личном чате
 *
 * @typedef {Object} Message
 * @property {string} id
 * @property {string} conversationId
 * @property {string} senderId
 * @property {'text'|'image'|'voice'|'sticker'} type
 * @property {string} body
 * @property {string|null} mediaUrl
 * @property {string|null} mimeType
 * @property {{ durationMs?: number, waveform?: number[], width?: number, height?: number }} meta
 * @property {string|null} stickerId
 * @property {string} createdAt
 * @property {boolean} deleted
 * @property {Object<string, string[]>} reactions   эмодзи → идентификаторы пользователей
 *
 * @typedef {Object} BackendHandlers
 * @property {(msg: Message) => void} onMessage             новое или изменённое сообщение
 * @property {() => void} onConversationsChanged            состав, участники, название, прочтение
 * @property {(event: { conversationId: string|null, messageId: string, emoji: string, userId: string, active: boolean }) => void} onReaction
 * @property {(profile: Profile) => void} onProfile
 * @property {(userId: string, at: string|null) => void} onPresence
 *
 * @typedef {Object} Backend
 * @property {'local'|'supabase'} mode
 * @property {() => Promise<Profile|null>} init
 * @property {(input: { email?: string, username: string, displayName: string, password: string }) => Promise<{ profile: Profile, needsEmailConfirmation?: boolean }>} signUp
 * @property {(input: { identifier: string, password: string }) => Promise<Profile>} signIn
 * @property {() => Promise<void>} signOut
 * @property {(id: string) => Promise<Profile|null>} getProfile
 * @property {(ids: string[]) => Promise<Profile[]>} getProfiles
 * @property {(query: string) => Promise<Profile[]>} searchUsers
 * @property {(patch: { displayName?: string, username?: string, about?: string, accentColor?: string, avatarBlob?: Blob|null }) => Promise<Profile>} updateProfile
 * @property {() => Promise<Conversation[]>} listConversations
 * @property {(ids: string[]) => Promise<Object<string, { lastMessage: Message|null, unread: number }>>} summarize
 * @property {(userId: string) => Promise<Conversation>} startDirect
 * @property {(input: { title: string, memberIds: string[], avatarBlob?: Blob|null }) => Promise<Conversation>} createGroup
 * @property {(id: string, patch: { title?: string, avatarBlob?: Blob|null }) => Promise<Conversation>} updateGroup
 * @property {(id: string, userIds: string[]) => Promise<void>} addMembers
 * @property {(id: string, userId: string) => Promise<void>} removeMember
 * @property {(conversationId: string, options: { before?: string, limit?: number }) => Promise<Message[]>} loadMessages
 * @property {(conversationId: string, payload: { type: string, body?: string, blob?: Blob, mimeType?: string, meta?: Object, stickerId?: string }) => Promise<Message>} sendMessage
 * @property {(conversationId: string, messageId: string) => Promise<Message>} deleteMessage
 * @property {(conversationId: string, messageId: string, emoji: string) => Promise<void>} toggleReaction
 * @property {(conversationId: string) => Promise<void>} markRead
 * @property {(handlers: BackendHandlers) => () => void} subscribe
 */

export const MESSAGE_TYPES = ['text', 'image', 'voice', 'sticker'];
