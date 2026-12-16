import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/Avatar'
import { BackArrow } from '../../games/room/BackArrow'
import { ChatView, type ChatLine, type Receipt } from '../../components/chat/ChatView'
import { ApiError } from '../../lib/http'
import { social } from '../../lib/social'
import type { ChatMessage, Friend } from '../../lib/socialTypes'
import styles from './ChatPanel.module.css'

const POLL_MS = 3000

/** Same messages with the same ticks, so a check that found nothing new doesn't redraw the chat. */
const signature = (list: ChatMessage[]) => list.map((m) => `${m.id}:${m.deliveredAt ? 1 : 0}${m.readAt ? 1 : 0}`).join()
const sameThread = (a: ChatMessage[] | null, b: ChatMessage[]) => a !== null && signature(a) === signature(b)

export const receipt = (m: ChatMessage): Receipt => (m.readAt ? 'read' : m.deliveredAt ? 'delivered' : 'sent')

// One-to-one chat with a friend. Checks for new messages every few seconds while the tab is visible.
export function ChatPanel({ friend, onBack }: { friend: Friend; onBack: () => void }) {
  const { user } = useAuth()
  const [messages, setMessages] = useState<ChatMessage[] | null>(null)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let alive = true
    setMessages(null)
    setProblem('')

    async function load() {
      if (!social || document.hidden) return
      try {
        const next = await social.getMessages(friend.userId)
        if (alive) {
          setMessages((prev) => (sameThread(prev, next) ? prev : next))
          setProblem('')
        }
      } catch (error) {
        if (!alive) return
        setProblem(
          error instanceof ApiError && error.status === 403
            ? 'You can only chat with friends.'
            : 'Can’t reach the chat right now. Retrying…',
        )
      }
    }

    void load()
    const timer = window.setInterval(load, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [friend.userId])

  const lines = useMemo<ChatLine[]>(
    () =>
      (messages ?? []).map((m) => ({
        id: m.id,
        mine: m.senderId === user?.id,
        author: null,
        body: m.body,
        at: m.createdAt,
        status: m.senderId === user?.id ? receipt(m) : undefined,
      })),
    [messages, user?.id, friend.username],
  )

  async function send(text: string) {
    if (!social) return
    const sent = await social.sendMessage(friend.userId, text)
    // Show it straight away; the next check adds anything the friend replied with.
    setMessages((prev) => (prev?.some((m) => m.id === sent.id) ? prev : [...(prev ?? []), sent]))
    void social.getMessages(friend.userId).then((next) => setMessages(next), () => undefined)
  }

  return (
    <div className={styles.panel}>
      <header className={styles.head}>
        <button type="button" className={styles.back} onClick={onBack} aria-label="Back to friends">
          <BackArrow size={18} />
        </button>
        <Avatar name={friend.username} size={40} />
        <h2 className={styles.name}>{friend.username}</h2>
      </header>
      <div className={styles.body}>
        <ChatView
          look="messenger"
          label={`Chat with ${friend.username}`}
          lines={lines}
          onSend={send}
          placeholder={`Message ${friend.username}`}
          emptyText={messages === null ? 'Loading…' : `Say hi to ${friend.username}.`}
          note={problem}
          disabled={messages === null && !problem}
        />
      </div>
    </div>
  )
}
