import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/Avatar'
import { Ticks } from '../../components/chat/ChatView'
import { ApiError } from '../../lib/http'
import { social } from '../../lib/social'
import type { Friend, FriendLists, UserMatch } from '../../lib/socialTypes'
import { ChatPanel, receipt } from './ChatPanel'
import styles from './FriendsPage.module.css'
import { useFriendLists } from './useFriendLists'

type Tab = 'chats' | 'requests' | 'sent'

const icon = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

// /friends and /friends/:friendId. A chat-app layout: your chats down the left, the open conversation on the right.
// The left side has three tabs: Chats, Requests (people who asked to be your friend) and Sent (requests you made).
export function FriendsPage() {
  const { friendId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { lists, error, reload } = useFriendLists()
  const [tab, setTab] = useState<Tab>('chats')
  const selected = lists?.friends.find((f) => f.userId === friendId)

  // Newest conversation first, like a messaging app; friends you haven't messaged yet follow by name.
  const chats = useMemo(
    () =>
      [...(lists?.friends ?? [])].sort(
        (a, b) =>
          (b.last?.createdAt ?? '').localeCompare(a.last?.createdAt ?? '') || a.username.localeCompare(b.username),
      ),
    [lists],
  )
  const unreadChats = chats.filter((f) => (f.unread ?? 0) > 0 && f.userId !== friendId).length

  const tabs: { id: Tab; label: string; badge: number }[] = [
    { id: 'chats', label: 'Chats', badge: unreadChats },
    { id: 'requests', label: 'Requests', badge: lists?.incoming.length ?? 0 },
    { id: 'sent', label: 'Sent', badge: lists?.outgoing.length ?? 0 },
  ]

  return (
    <div className={[styles.app, friendId && styles.hasChat].filter(Boolean).join(' ')} data-wide="">
      <aside className={styles.side}>
        <header className={styles.sideHead}>
          <h1>Friends</h1>
        </header>

        <AddFriend
          lists={lists}
          onSent={async () => {
            await reload()
            setTab('sent')
          }}
        />

        <div className={styles.tabs} role="tablist" aria-label="Friends">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="friends-list"
              className={[styles.tab, tab === t.id && styles.tabActive].filter(Boolean).join(' ')}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.badge > 0 && (
                <span className={[styles.badge, t.id === 'requests' && styles.badgeHot].filter(Boolean).join(' ')}>
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className={styles.listWrap} id="friends-list" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {error && (
            <p className={styles.problem} role="alert">
              {error}
            </p>
          )}

          {!lists ? (
            <p className={styles.empty}>Loading…</p>
          ) : tab === 'chats' ? (
            lists.friends.length === 0 ? (
              <Empty title="No chats yet">Add someone by username above to start chatting.</Empty>
            ) : (
              <ul className={styles.list}>
                {chats.map((f) => {
                  const open = f.userId === friendId
                  const unread = open ? 0 : (f.unread ?? 0)
                  const mine = f.last?.senderId === user?.id
                  return (
                    <li key={f.userId}>
                      <Link
                        to={`/friends/${f.userId}`}
                        className={[styles.row, open && styles.current].filter(Boolean).join(' ')}
                        aria-current={open ? 'page' : undefined}
                      >
                        <Avatar name={f.username} size={48} />
                        <span className={styles.rowText}>
                          <span className={styles.rowTop}>
                            <span className={styles.rowName}>{f.username}</span>
                            {f.last && (
                              <time
                                className={[styles.rowTime, unread > 0 && styles.rowTimeHot].filter(Boolean).join(' ')}
                                dateTime={f.last.createdAt}
                              >
                                {listTime(f.last.createdAt)}
                              </time>
                            )}
                          </span>
                          <span className={styles.rowBottom}>
                            <span className={[styles.rowSub, unread > 0 && styles.rowSubHot].filter(Boolean).join(' ')}>
                              {f.last && mine && <Ticks status={receipt(f.last)} className={styles.rowTicks} />}
                              {f.last ? f.last.body : 'Say hi 👋'}
                            </span>
                            {unread > 0 && (
                              <span className={styles.unread} aria-label={`${unread} unread`}>
                                {unread > 99 ? '99+' : unread}
                              </span>
                            )}
                          </span>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )
          ) : tab === 'requests' ? (
            lists.incoming.length === 0 ? (
              <Empty title="No friend requests">When someone adds you, it shows up here.</Empty>
            ) : (
              <ul className={styles.list}>
                {lists.incoming.map((r) => (
                  <li key={r.friendshipId} className={styles.row}>
                    <Avatar name={r.username} size={46} />
                    <span className={styles.rowText}>
                      <span className={styles.rowName}>{r.username}</span>
                      <span className={styles.rowSub}>Wants to be your friend</span>
                    </span>
                    <span className={styles.actions}>
                      <button
                        type="button"
                        className={[styles.round, styles.accept].join(' ')}
                        aria-label={`Accept ${r.username}`}
                        onClick={() => answer(r, true)}
                      >
                        <svg {...icon}>
                          <path d="m5 12.5 4.5 4.5L19 7.5" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className={[styles.round, styles.decline].join(' ')}
                        aria-label={`Decline ${r.username}`}
                        onClick={() => answer(r, false)}
                      >
                        <svg {...icon}>
                          <path d="M6 6l12 12M18 6 6 18" />
                        </svg>
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : lists.outgoing.length === 0 ? (
            <Empty title="No requests sent">Requests you send wait here until they are answered.</Empty>
          ) : (
            <ul className={styles.list}>
              {lists.outgoing.map((r) => (
                <li key={r.friendshipId} className={styles.row}>
                  <Avatar name={r.username} size={46} />
                  <span className={styles.rowText}>
                    <span className={styles.rowName}>{r.username}</span>
                    <span className={styles.rowSub}>Request sent · waiting</span>
                  </span>
                  <button type="button" className={styles.cancel} onClick={() => cancel(r)}>
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <section className={styles.chat} aria-label="Conversation">
        {selected ? (
          <ChatPanel key={selected.userId} friend={selected} onBack={() => navigate('/friends')} />
        ) : (
          <div className={styles.pick}>
            <div className={styles.pickIcon}>
              <svg {...icon} width={40} height={40} strokeWidth={1.4}>
                <path d="M20 12a8 8 0 0 1-11.7 7.1L4 20l1-4.1A8 8 0 1 1 20 12Z" />
              </svg>
            </div>
            <h2>{friendId && lists ? 'That person isn’t on your friends list' : 'Pick a chat'}</h2>
            <p>Choose a friend on the left to see your conversation.</p>
          </div>
        )}
      </section>
    </div>
  )

  async function answer(request: Friend, accept: boolean) {
    await social?.respond(request.friendshipId, accept)
    await reload()
  }

  async function cancel(request: Friend) {
    await social?.removeFriend(request.friendshipId)
    await reload()
  }
}

function Empty({ title, children }: { title: string; children: string }) {
  return (
    <div className={styles.empty}>
      <strong>{title}</strong>
      <span>{children}</span>
    </div>
  )
}

/** Time beside a chat in the list: the time today, then "Yesterday", a weekday, or a short date. */
function listTime(at: string, now = new Date()): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(now) - start(d)) / 86_400_000)
  if (days === 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'short' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

const SEARCH_DELAY_MS = 180

/** The part of a username that matches what was typed, in bold. */
function Highlight({ name, query }: { name: string; query: string }) {
  const at = query ? name.indexOf(query) : -1
  if (at < 0) return <>{name}</>
  return (
    <>
      {name.slice(0, at)}
      <mark>{name.slice(at, at + query.length)}</mark>
      {name.slice(at + query.length)}
    </>
  )
}

// The add-a-friend box. As you type it lists the usernames that match, each with what you can do: add them,
// see that a request is waiting, or open the chat if you are already friends.
function AddFriend({ lists, onSent }: { lists: FriendLists | null; onSent: () => Promise<void> }) {
  const [username, setUsername] = useState('')
  const [sending, setSending] = useState('')
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const [found, setFound] = useState<{ query: string; users: UserMatch[] } | null>(null)
  const query = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')

  useEffect(() => {
    if (!query || !social) {
      setFound(null)
      return
    }
    let alive = true
    const timer = window.setTimeout(() => {
      social!.searchUsers(query).then(
        (users) => alive && setFound({ query, users }),
        () => alive && setFound({ query, users: [] }),
      )
    }, SEARCH_DELAY_MS)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [query])

  function relation(userId: string): 'friend' | 'sent' | 'incoming' | null {
    if (lists?.friends.some((f) => f.userId === userId)) return 'friend'
    if (lists?.outgoing.some((f) => f.userId === userId)) return 'sent'
    if (lists?.incoming.some((f) => f.userId === userId)) return 'incoming'
    return null
  }

  async function add(name: string) {
    if (!name || !social || sending) return
    setSending(name)
    setMessage(null)
    try {
      await social.sendRequest(name)
      setMessage({ text: `Request sent to ${name}.`, ok: true })
      setUsername('')
      await onSent()
    } catch (error) {
      setMessage({
        text: error instanceof ApiError ? error.message : 'Couldn’t send that request. Try again.',
        ok: false,
      })
    } finally {
      setSending('')
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void add(query)
  }

  const results = found && found.query === query ? found.users : null

  return (
    <form className={styles.add} onSubmit={submit} noValidate role="search">
      <div className={styles.addField}>
        <svg {...icon} width={18} height={18}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        <input
          type="search"
          aria-label="Find a friend by username"
          aria-controls="friend-search-results"
          placeholder="Find a friend by username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          value={username}
          onChange={(e) => {
            setUsername(e.target.value)
            setMessage(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setUsername('')
          }}
        />
      </div>

      {query && (
        <div id="friend-search-results" className={styles.results} aria-live="polite">
          {results === null ? (
            <p className={styles.resultsNote}>Searching…</p>
          ) : results.length === 0 ? (
            <p className={styles.resultsNote}>No one’s username contains “{query}”.</p>
          ) : (
            <ul className={styles.resultList}>
              {results.map((u) => {
                const rel = relation(u.userId)
                return (
                  <li key={u.userId} className={styles.result}>
                    <Avatar name={u.username} size={36} />
                    <span className={styles.resultName}>
                      <Highlight name={u.username} query={query} />
                    </span>
                    {rel === 'friend' ? (
                      <Link to={`/friends/${u.userId}`} className={styles.resultLink} onClick={() => setUsername('')}>
                        Chat
                      </Link>
                    ) : rel === 'sent' ? (
                      <span className={styles.resultState}>Requested</span>
                    ) : rel === 'incoming' ? (
                      <span className={styles.resultState}>Wants to add you</span>
                    ) : (
                      <button
                        type="button"
                        className={styles.send}
                        disabled={Boolean(sending)}
                        onClick={() => void add(u.username)}
                        aria-label={`Add ${u.username}`}
                      >
                        {sending === u.username ? '…' : 'Add'}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {message && (
        <p className={message.ok ? styles.ok : styles.bad} role={message.ok ? 'status' : 'alert'}>
          {message.text}
        </p>
      )}
    </form>
  )
}
