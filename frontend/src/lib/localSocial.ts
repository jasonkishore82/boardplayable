import { authBackend } from './auth'
import { request } from './http'
import type { ChatMessage, Friend, FriendLists, SocialBackend } from './socialTypes'

type MessageJson = {
  id: string
  sender_id: string
  body: string
  created_at: string
  delivered_at: string | null
  read_at: string | null
}
type FriendJson = { friendship_id: string; user_id: string; username: string; last?: MessageJson | null; unread?: number }

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = await authBackend?.getSession()
  return request<T>(path, init, session?.accessToken)
}

const toMessage = (m: MessageJson): ChatMessage => ({
  id: m.id,
  senderId: m.sender_id,
  body: m.body,
  createdAt: m.created_at,
  deliveredAt: m.delivered_at ?? null,
  readAt: m.read_at ?? null,
})
const toFriend = (f: FriendJson): Friend => ({
  friendshipId: f.friendship_id,
  userId: f.user_id,
  username: f.username,
  ...(f.last !== undefined && { last: f.last && toMessage(f.last), unread: f.unread ?? 0 }),
})

// Local testing: friends and chat live in the Python API's SQLite file.
export const localSocial: SocialBackend = {
  async listFriends(): Promise<FriendLists> {
    const data = await call<{ friends: FriendJson[]; incoming: FriendJson[]; outgoing: FriendJson[] }>('/v1/local/friends')
    return { friends: data.friends.map(toFriend), incoming: data.incoming.map(toFriend), outgoing: data.outgoing.map(toFriend) }
  },

  async searchUsers(query) {
    const found = await call<{ user_id: string; username: string }[]>(
      `/v1/local/users/search?${new URLSearchParams({ q: query })}`,
    )
    return found.map((u) => ({ userId: u.user_id, username: u.username }))
  },

  async sendRequest(username) {
    await call('/v1/local/friends/request', { method: 'POST', body: JSON.stringify({ username }) })
  },

  async respond(friendshipId, accept) {
    await call(`/v1/local/friends/${encodeURIComponent(friendshipId)}/respond`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    })
  },

  async removeFriend(friendshipId) {
    await call(`/v1/local/friends/${encodeURIComponent(friendshipId)}`, { method: 'DELETE' })
  },

  async getMessages(friendId) {
    return (await call<MessageJson[]>(`/v1/local/messages/${encodeURIComponent(friendId)}`)).map(toMessage)
  },

  async sendMessage(friendId, body) {
    return toMessage(
      await call<MessageJson>(`/v1/local/messages/${encodeURIComponent(friendId)}`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      }),
    )
  },
}
