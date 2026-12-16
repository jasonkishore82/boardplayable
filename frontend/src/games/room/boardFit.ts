import { useLayoutEffect, type RefObject } from 'react'

const PAGE_BOTTOM = 28 // the page's padding under the board, plus a little air
const PLAYER_STRIP = 38 + 8 // on a narrow screen a player and a gap come between the board and the page's edge

/**
 * Sizes the board to the window: the room from the board's top edge down to the bottom of the window, less what sits
 * under it. Written to --chess-board on the page root, which the table's CSS uses for the board
 * and the column beside it (Room.module.css). Measured, rather than worked out from 100dvh in CSS, so it holds at any
 * zoom and in any frame. `largest` is for a game whose board needs no more than that.
 */
export function useBoardFit(ref: RefObject<HTMLElement | null>, largest = 1000) {
  useLayoutEffect(() => {
    const root = document.documentElement
    let frame = 0
    const fit = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = ref.current
        if (!el) return
        const top = el.getBoundingClientRect().top + window.scrollY
        const below = PAGE_BOTTOM + (window.innerWidth < 1000 ? PLAYER_STRIP : 0)
        const size = Math.round(Math.min(largest, Math.max(320, window.innerHeight - top - below)))
        root.style.setProperty('--chess-board', `${size}px`)
      })
    }
    fit()
    window.addEventListener('resize', fit)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fit)
      root.style.removeProperty('--chess-board')
    }
  }, [ref, largest])
}
