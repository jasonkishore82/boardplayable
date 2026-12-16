import { useEffect, useRef, type RefObject } from 'react'

/**
 * Keyboard behaviour for a pop-up: its first button takes the focus, Tab stays inside it, Escape closes it, and the
 * focus goes back to where it was afterwards.
 */
export function useModal(box: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const before = document.activeElement
    const buttons = () => [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])]
    buttons()[0]?.focus()

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
      if (event.key !== 'Tab') return
      const all = buttons()
      const at = all.indexOf(document.activeElement as HTMLElement)
      const next = event.shiftKey ? at - 1 : at + 1
      if (at >= 0 && next >= 0 && next < all.length) return // the browser's own step is inside the pop-up
      event.preventDefault()
      all[event.shiftKey ? all.length - 1 : 0]?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [box])
}
