import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { initials } from '../../lib/initials'
import { Avatar } from '../Avatar'
import styles from './ChatView.module.css'

export type ChatLine = {
  id: string
  mine: boolean
  /** Shown above other people's messages. */
  author?: string | null
  body: string
  at: string
  /** Pictures to try for the author, e.g. a computer opponent's portrait. Initials are shown without one. */
  avatar?: string[]
  /** A note from the room rather than a person, shown centred with its time, e.g. "Game 2 started · 20:41". */
  system?: boolean
  /** Your own messages in a direct chat: one grey tick when sent, two grey once delivered, two green once read. */
  status?: Receipt
}

export type Receipt = 'sent' | 'delivered' | 'read'

type Props = {
  /** Accessible name for the conversation, e.g. "Chat with ada". */
  label: string
  lines: ChatLine[]
  onSend: (text: string) => Promise<void> | void
  maxLength?: number
  placeholder?: string
  emptyText?: string
  disabled?: boolean
  /** Message shown under the box, e.g. when the connection dropped. */
  note?: string
  /** Ready-made messages offered in the emoji panel, sent with one tap (e.g. "Good game!" in a game room). */
  quickReplies?: string[]
  /** "messenger" is the friend chat: bubbles with tails on a patterned wallpaper, a divider for each day, and the
   *  time and ticks tucked into the bubble. "room" (the default) is the compact in-game chat. */
  look?: 'room' | 'messenger'
}

/** Messages from the same person this close together share one tail and sit closer. */
const GROUP_MS = 5 * 60_000

function dayKey(at: string): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** "Today", "Yesterday", a weekday within the last week, then a date. */
export function dayLabel(at: string, now = new Date()): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(now) - start(d)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'long' })
  return d.toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  })
}

const RECEIPT_TEXT: Record<Receipt, string> = { sent: 'Sent', delivered: 'Delivered', read: 'Read' }

/** WhatsApp-style ticks: one for sent, two for delivered, two in green for read. */
export function Ticks({ status, className }: { status: Receipt; className?: string }) {
  return (
    <span className={[styles.ticks, status === 'read' && styles.ticksRead, className].filter(Boolean).join(' ')}>
      <svg width={status === 'sent' ? 12 : 17} height="11" viewBox={status === 'sent' ? '0 0 12 11' : '0 0 17 11'} aria-hidden="true" focusable="false">
        {status === 'sent' ? (
          <path d="M1.5 6l3 3 6-7.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path d="M1.5 6l3 3 6-7.5M7.2 8.4l.6.6 6-7.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
      <span className={styles.visuallyHidden}>{RECEIPT_TEXT[status]}</span>
    </span>
  )
}

const EMOJI = [
  '😀', '😂', '🤣', '😅', '😊', '😍', '😎', '🤔',
  '😮', '😬', '😢', '😭', '😡', '🥳', '😴', '🤯',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '🤝', '👋',
  '❤️', '🔥', '⭐', '🎉', '💯', '⚡', '♟️', '🏆',
]

function time(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

// A conversation: scrolling messages and a box to write in. Used for friend chat and in-game chat.
export function ChatView({
  label,
  lines,
  onSend,
  maxLength = 1000,
  placeholder = 'Write a message',
  emptyText,
  disabled,
  note,
  quickReplies,
  look = 'room',
}: Props) {
  const messenger = look === 'messenger'
  const inputId = useId()
  const [text, setText] = useState('')
  const [picking, setPicking] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pickerRef = useRef<HTMLDivElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  // Keep the newest message in view, unless the reader has scrolled up to read.
  useEffect(() => {
    const el = logRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [lines.length])

  function onScroll() {
    const el = logRef.current
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
  }

  // The emoji panel closes on Escape or a click anywhere else.
  useEffect(() => {
    if (!picking) return
    const onDown = (event: MouseEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setPicking(false)
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPicking(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [picking])

  /** Put an emoji where the cursor is, and leave the cursor after it. */
  function insert(emoji: string) {
    const input = inputRef.current
    const start = input?.selectionStart ?? text.length
    const end = input?.selectionEnd ?? text.length
    const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, maxLength)
    setText(next)
    requestAnimationFrame(() => {
      if (!input) return
      input.focus()
      const at = Math.min(next.length, start + emoji.length)
      input.setSelectionRange(at, at)
    })
  }

  async function submit(event?: FormEvent, preset?: string) {
    event?.preventDefault()
    const body = (preset ?? text).trim()
    if (!body || sending || disabled) return
    setSending(true)
    setError('')
    try {
      await onSend(body)
      if (preset === undefined) setText('')
      setPicking(false)
      stick.current = true
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Couldn’t send that. Try again.')
    } finally {
      setSending(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends. Shift+Enter adds a new line.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }

  return (
    <div className={[styles.chat, messenger && styles.messenger].filter(Boolean).join(' ')}>
      <div
        ref={logRef}
        className={styles.log}
        role="log"
        aria-label={label}
        aria-live="polite"
        tabIndex={0}
        onScroll={onScroll}
      >
        {lines.length === 0 && emptyText && <p className={styles.empty}>{emptyText}</p>}
        {lines.map((line, i) => {
          if (messenger) {
            const prev = lines[i - 1]
            const newDay = !prev || dayKey(prev.at) !== dayKey(line.at)
            const joined =
              !newDay &&
              !prev.system &&
              prev.mine === line.mine &&
              prev.author === line.author &&
              new Date(line.at).getTime() - new Date(prev.at).getTime() < GROUP_MS
            return (
              <Fragment key={line.id}>
                {newDay && (
                  <p className={styles.day}>
                    <span>{dayLabel(line.at)}</span>
                  </p>
                )}
                {line.system ? (
                  <p className={styles.day}>
                    <span>{line.body}</span>
                  </p>
                ) : (
                  <div
                    className={[styles.bubbleRow, line.mine && styles.mine, joined ? styles.joined : styles.tail]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <div className={styles.bubble}>
                      {!line.mine && line.author && !joined && <span className={styles.author}>{line.author}</span>}
                      <p className={styles.text}>
                        {line.body}
                        <span className={line.status ? styles.spacerTicks : styles.spacer} aria-hidden="true" />
                      </p>
                      <span className={styles.meta}>
                        <time dateTime={line.at}>{time(line.at)}</time>
                        {line.mine && line.status && <Ticks status={line.status} />}
                      </span>
                    </div>
                  </div>
                )}
              </Fragment>
            )
          }
          if (line.system) {
            return (
              <p key={line.id} className={styles.system}>
                <span>{line.body}</span>
                <span className={styles.systemTime}>{time(line.at)}</span>
              </p>
            )
          }
          const name = line.mine ? 'You' : (line.author ?? 'Player')
          return (
            <div key={line.id} className={[styles.row, line.mine && styles.mine].filter(Boolean).join(' ')}>
              {!line.mine &&
                (line.avatar ? (
                  <Avatar name={name} src={line.avatar} size={32} />
                ) : (
                  <span className={styles.avatar} aria-hidden="true">
                    {initials(name)}
                  </span>
                ))}
              <div className={styles.card}>
                {!line.mine && <span className={styles.author}>{name}</span>}
                <p className={styles.body}>{line.body}</p>
                <span className={styles.time}>{time(line.at)}</span>
              </div>
            </div>
          )
        })}
      </div>

      <form className={styles.composer} onSubmit={submit}>
        <div className={styles.emojiWrap} ref={pickerRef}>
          <button
            type="button"
            className={styles.emojiButton}
            aria-label="Emoji and quick messages"
            aria-expanded={picking}
            disabled={disabled}
            onClick={() => setPicking((open) => !open)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
            </svg>
          </button>
          {picking && (
            <div className={styles.picker} role="dialog" aria-label="Emoji and quick messages">
              {quickReplies && quickReplies.length > 0 && (
                <div className={styles.quick}>
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      className={styles.quickReply}
                      disabled={sending}
                      onClick={() => void submit(undefined, reply)}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}
              <div className={styles.emojiGrid}>
                {EMOJI.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className={styles.emoji}
                    aria-label={`Add ${emoji}`}
                    onClick={() => insert(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <label htmlFor={inputId} className={styles.visuallyHidden}>
          {placeholder}
        </label>
        <textarea
          ref={inputRef}
          id={inputId}
          className={styles.input}
          rows={1}
          value={text}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          autoComplete="off"
        />
        <button type="submit" className={styles.send} disabled={sending || disabled || !text.trim()} aria-label="Send">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M21 3L10 14M21 3l-7 18-4-7-7-4 18-7z" />
          </svg>
        </button>
      </form>
      <div aria-live="polite" className={styles.below}>
        {error ? <p className={styles.error}>{error}</p> : note ? <p className={styles.note}>{note}</p> : null}
      </div>
    </div>
  )
}
