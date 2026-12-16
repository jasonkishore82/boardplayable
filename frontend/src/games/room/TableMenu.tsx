import { useEffect, useRef, useState } from 'react'
import styles from './Room.module.css'

export type MenuItem = { label: string; onClick: () => void }

type Props = {
  items: MenuItem[]
  /** True while a file is being saved. The button waits until it is done. */
  busy: boolean
  /** Opens below the button instead of above it, when the button is near the top of the page. */
  down?: boolean
}

/** The "⋯" button in the column: the things you need now and then, such as saving a picture of the board. */
export function TableMenu({ items, busy, down }: Props) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // Escape or a click anywhere else closes the menu.
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const choose = (action: () => void) => () => {
    setOpen(false)
    action()
  }

  return (
    <div
      className={styles.menuWrap}
      ref={wrap}
      onBlur={(event) => {
        // Tabbing past the last item closes it.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className={styles.exportButton}
        aria-label={busy ? 'Saving' : 'More'}
        title="More"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((was) => !was)}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className={styles.menu} data-down={down ? '' : undefined}>
          {items.map((item) => (
            <button key={item.label} type="button" className={styles.menuItem} onClick={choose(item.onClick)}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
