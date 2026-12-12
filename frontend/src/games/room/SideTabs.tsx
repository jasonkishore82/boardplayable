import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import styles from './Room.module.css'

type Props = {
  chatOpen: boolean
  onChatOpen: (open: boolean) => void
  /** Messages that arrived while the chat was not showing. */
  unread: number
  /** The moves. */
  panel: ReactNode
  /** Null when there is nobody to chat with; the moves then get a plain heading instead of tabs. */
  chat: ReactNode
}

/** The moves and the chat, one at a time, in the column beside the board. */
export function SideTabs({ chatOpen, onChatOpen, unread, panel, chat }: Props) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)

  if (!chat) {
    return (
      <section className={styles.tabPanel} aria-labelledby={`${id}-moves`}>
        <h2 id={`${id}-moves`} className={styles.tabHeading}>
          Moves
        </h2>
        {panel}
      </section>
    )
  }

  // Left and right arrows move between the tabs, as in any tab list.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = !chatOpen
    onChatOpen(next)
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next ? 1 : 0]?.focus()
  }

  const tab = (name: 'moves' | 'chat', selected: boolean, label: ReactNode) => (
    <button
      type="button"
      role="tab"
      id={`${id}-${name}`}
      aria-selected={selected}
      aria-controls={`${id}-panel`}
      tabIndex={selected ? 0 : -1}
      className={styles.tab}
      onClick={() => onChatOpen(name === 'chat')}
    >
      {label}
    </button>
  )

  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Game panel" ref={list} onKeyDown={onKeyDown}>
        {tab('moves', !chatOpen, 'Moves')}
        {tab(
          'chat',
          chatOpen,
          <>
            Chat
            {unread > 0 && (
              <span className={styles.chatBadge} aria-label={`${unread} new`}>
                {unread}
              </span>
            )}
          </>,
        )}
      </div>
      <div
        className={styles.tabPanel}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${chatOpen ? 'chat' : 'moves'}`}
      >
        {chatOpen ? <div className={styles.chatBody}>{chat}</div> : panel}
      </div>
    </>
  )
}
