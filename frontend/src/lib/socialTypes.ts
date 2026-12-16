// Friends and direct messages, whichever service provides them (Supabase, or the local SQLite API).

export type Friend = {
  friendshipId: string
  userId: string
  username: string
  /** Accepted friends only: the newest message either of you sent, if any. */
  last?: ChatMessage | null
  /** Accepted friends only: their messages you haven't opened yet. */
  unread?: number
}

/** Someone found by the add-a-friend search. */
export type UserMatch = {
  userId: string
  username: string
}

export type FriendLists = {
  friends: Friend[]
  /** Requests other people sent you. */
  incoming: Friend[]
  /** Requests you sent that nobody has answered yet. */
  outgoing: Friend[]
}

export type ChatMessage = {
  id: string
  senderId: string
  body: string
  createdAt: string
  /** When it reached the recipient's app. Null until then. */
  deliveredAt: string | null
  /** When the recipient opened the chat and saw it. Null until then. */
  readAt: string | null
}

export interface SocialBackend {
  /** Also tells the service that your app has received every message sent to you so far. */
  listFriends(): Promise<FriendLists>
  /** Up to 8 other people whose username contains `query`, those starting with it first. */
  searchUsers(query: string): Promise<UserMatch[]>
  /** Throws ApiError: 404 no such user, 400 yourself, 409 already friends or requested. */
  sendRequest(username: string): Promise<void>
  respond(friendshipId: string, accept: boolean): Promise<void>
  removeFriend(friendshipId: string): Promise<void>
  /** The latest messages with a friend, oldest first. Marks the friend's messages as read. */
  getMessages(friendId: string): Promise<ChatMessage[]>
  sendMessage(friendId: string, body: string): Promise<ChatMessage>
}
