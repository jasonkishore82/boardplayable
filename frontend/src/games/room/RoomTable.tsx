import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Button } from '../../components/Button'
import { ChatView, type ChatLine } from '../../components/chat/ChatView'
import { isBotId, playerAvatarUrls } from '../../lib/avatars'
import { hasScene } from '../../three/scenes'
import { recordGame } from '../../lib/gameHistory'
import {
  boardElement,
  captureElement,
  downloadDataUrl,
  exportName,
  exportPdf,
  historyTable,
  type Captured,
  type PdfRound,
} from './export'
import { BackArrow } from './BackArrow'
import { InvitePanel } from './InvitePanel'
import { describeResult } from './result'
import { ResultCard } from './ResultCard'
import { SideTabs } from './SideTabs'
import { TableMenu, type MenuItem } from './TableMenu'
import { TableViewContext, readSavedView, saveView, type ViewMode } from './tableView'
import { useRoom, type RoomPlayer } from './useRoom'
import styles from './Room.module.css'

/** `rating` is the player's Elo rating, sent in rated games only (null while it is still loading). */
export type Seat = { id: string; username: string | null; rating?: number | null } | null

/** What every game's state has in common. The rest is up to the game. */
export type RoomGame = {
  seats: Record<string, Seat>
  winner: string | null
  /** The moves played this round, oldest first. Used for the PDF export. */
  history?: string[]
}

export type TableContext<State> = {
  game: State
  myId: string | undefined
  /** True when this player holds a seat (as opposed to watching). */
  seated: boolean
  /** Everyone connected to the room. A seat's player may be missing from it. */
  players: RoomPlayer[]
  /** Sends a message to the room. Problems are shown under the board. */
  send: (message: Record<string, unknown>) => void
}

/** With `wide`: the parts of the frame a game places itself once it is over. */
export type TableTools = { menu: ReactNode; savePdf: () => void; saving: boolean }

type Props<State extends RoomGame> = {
  gameId: string
  title: string
  code: string
  /** Computer opponent to play (e.g. "easy", "medium"). Only takes effect when this player opens the room. */
  bot?: string
  /** The side the player asked for in the lobby. Only used when they are given a seat. */
  seat?: string
  /** Minutes each side gets, in games with a clock. Only takes effect when this player opens the room. */
  minutes?: string
  /** BPT bet on each round. Only takes effect when this player opens the room. */
  stake?: string
  /** The chess layout: a board as tall as the window with one column beside it. From the top the column holds `top`,
      the invite until an opponent joins and then the side panel and the chat as tabs, the buttons, and `bottom`. On a
      narrow screen `top` and `bottom` go directly above and below the board. */
  wide?: boolean
  /** With `wide`: the player across the board, and the one on this side of it. */
  top?: (context: TableContext<State>) => ReactNode
  bottom?: (context: TableContext<State>) => ReactNode
  /** With `wide`: what goes above the tabs, such as an offer from the opponent. Once the game is over this is the
      result, and it takes the place of the pop-up card and of the buttons at the foot of the column. */
  status?: (context: TableContext<State>, tools: TableTools) => ReactNode
  /** With `wide`: the game's own entries in the "⋯" menu. */
  menuItems?: MenuItem[]
  /** With `wide`: the name of the side panel's tab. */
  panelTitle?: string
  /** Heading of the side panel. */
  sideTitle?: string | null
  /** The scores, shown in the side panel next to the board. */
  scores?: (context: TableContext<State>) => ReactNode
  /** Extra buttons before the exports (chess puts Resign here). With `wide` they are at the foot of the column. */
  actions?: (context: TableContext<State>) => ReactNode
  /** Renders the board and anything that belongs above it. */
  children: (context: TableContext<State>) => ReactNode
}

// The frame every game shares: invite link, connection handling, rematch button and chat.
export function RoomTable<State extends RoomGame>({
  gameId,
  title,
  code,
  bot,
  seat,
  minutes,
  stake,
  wide,
  top,
  bottom,
  panelTitle = 'Moves',
  sideTitle = 'Scores',
  scores,
  status: statusLine,
  menuItems = [],
  actions,
  children,
}: Props<State>) {
  const { user } = useAuth()
  const { status, players, game, chat, notice, failure, send } = useRoom<State>(`${gameId}:${code}`, { bot, seat, minutes, stake })
  const [copied, setCopied] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)
  const [moveError, setMoveError] = useState('')
  const has3d = hasScene(gameId)
  const [savedView, setSavedView] = useState<ViewMode>(readSavedView)
  const view: ViewMode = has3d ? savedView : 'standard'
  const playRef = useRef<HTMLElement>(null)
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null)
  const [exportError, setExportError] = useState('')
  // Hidden, the chat becomes a "Chat" button in the corner with a count of unread messages. In the wide layout it is a
  // tab, and the side panel is the one showing at first.
  const [chatOpen, setChatOpen] = useState(!wide)
  const [seenCount, setSeenCount] = useState(0)
  const [resultOpen, setResultOpen] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const lastWinner = useRef<string | null | undefined>(undefined)
  // Every game finished in this room while it was open (rematches make more than one). The PDF holds all of them.
  const [finished, setFinished] = useState<PdfRound[]>([])
  const recordedCurrent = useRef(false)
  const gameRef = useRef(game)
  gameRef.current = game

  // The result card pops up when a game ends while you are in it. It does not pop up when you open a game that
  // had already ended, and it goes away when a rematch starts.
  const winner = game ? game.winner : undefined
  useEffect(() => {
    if (winner === undefined) return // no game state yet
    if (lastWinner.current === undefined) {
      lastWinner.current = winner
      return
    }
    if (!lastWinner.current && winner) {
      if (wide) {
        // The result is in the column, which a full-screen board hides.
        if (document.fullscreenElement) void document.exitFullscreen()
      } else {
        setResultOpen(true)
      }
      if (winner === 'aborted') {
        lastWinner.current = winner // called off before it began: nothing to keep
        return
      }
      // Keep this game for the PDF: its final position now, before a rematch clears the board.
      const ended = gameRef.current
      if (ended) {
        recordedCurrent.current = true
        // And in the player's game history (Profile), if they played in it.
        const mySeat = user ? Object.entries(ended.seats).find(([, who]) => who?.id === user.id)?.[0] : undefined
        if (user && mySeat) {
          const other = Object.entries(ended.seats).find(([seat]) => seat !== mySeat)?.[1]
          recordGame(user.id, {
            id: `${gameId}:${code}:${Date.now()}`,
            gameId,
            title,
            opponent: other?.username ?? 'Opponent',
            result: winner === 'draw' ? 'draw' : winner === mySeat ? 'won' : 'lost',
            at: Date.now(),
            moves: ended.history?.length ?? 0,
          })
        }
        window.setTimeout(async () => {
          let image: Captured | null = null
          try {
            if (playRef.current) image = await captureElement(boardElement(playRef.current), 'JPEG')
          } catch {
            // The PDF still lists the game's moves without a picture.
          }
          setFinished((list) => [...list, roundOf(ended, image, list.length + 1)])
        }, 400)
      }
    }
    if (!winner) {
      setResultOpen(false)
      recordedCurrent.current = false
    }
    lastWinner.current = winner
    // roundOf only reads its arguments and the values listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winner])

  // In full screen only the board is on screen, so the card is drawn inside it there.
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement !== null)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  function setView(next: ViewMode) {
    setSavedView(next)
    saveView(next)
  }

  const seats = game ? Object.values(game.seats) : []
  const seated = seats.some((seat) => seat && seat.id === user?.id)
  // People in the room who hold no seat. A computer opponent holds a seat but is not in the room.
  const seatIds = new Set(seats.map((seat) => seat?.id))
  const watching = players.filter((p) => !seatIds.has(p.id)).length

  const result = game ? describeResult(gameId, game as RoomGame & { reason?: string | null }, user?.id) : null
  const resultCard = (contained: boolean) =>
    result && resultOpen ? (
      <ResultCard
        result={result}
        contained={contained}
        onClose={() => setResultOpen(false)}
        onRematch={
          seated
            ? () => {
                setResultOpen(false)
                safeSend({ type: 'rematch' })
              }
            : undefined
        }
        onExport={exportAsPdf}
        exporting={exporting === 'pdf'}
      />
    ) : null

  const lines: ChatLine[] = chat.map((m) => ({
    id: m.id,
    mine: m.from === user?.id,
    author: m.username ?? 'Player',
    body: m.text,
    at: m.at,
    avatar: playerAvatarUrls(m.from),
    system: m.system,
  }))

  // The wide layout shows the invite until an opponent has sat down. Once moves are played the seat is kept for them.
  const inviting = !!wide && !!game && !game.winner && !game.history?.length && seats.some((who) => !who)
  // Nobody reads the chat in a game against the computer.
  const againstBot = seats.some((who) => isBotId(who?.id))

  // Notes from the room ("Game 2 started") are not messages to catch up on.
  const unread = chatOpen ? 0 : chat.slice(seenCount).filter((m) => !m.system).length

  function showChat(open: boolean) {
    setChatOpen(open)
    setSeenCount(chat.length)
  }

  function safeSend(message: Record<string, unknown>) {
    try {
      send(message)
      setMoveError('')
    } catch (error) {
      setMoveError(error instanceof Error ? error.message : 'Couldn’t play that move.')
    }
  }

  // A picture of just the board as it is on screen, in whichever view is showing.
  async function exportScreenshot() {
    if (!playRef.current) return
    setExporting('png')
    setExportError('')
    try {
      const shot = await captureElement(boardElement(playRef.current))
      downloadDataUrl(exportName(gameId, 'png'), shot.dataUrl)
    } catch {
      setExportError('Couldn’t save the screenshot. Try again.')
    } finally {
      setExporting(null)
    }
  }

  // One game of the PDF: the players, the result, the position and every move.
  function roundOf(g: NonNullable<typeof game>, image: Captured | null, number: number): PdfRound {
    const won = g.winner
    const result = !won
      ? 'Game in progress'
      : won === 'draw' || won === 'aborted'
        ? `Result: ${won}`
        : `Result: ${g.seats[won]?.username ?? won} won`
    const names = Object.entries(g.seats).map(([seat, who]) => `${seat}: ${who?.username ?? 'empty seat'}`)
    const scores = (g as unknown as { scores?: Record<string, number> }).scores
    return {
      title: won ? `${title} - final position` : `${title} - position`,
      subtitle: `Game ${number}  ·  Room ${code}  ·  ${new Date().toLocaleString()}`,
      lines: [
        result,
        `Players: ${names.join('   ·   ')}`,
        ...(scores
          ? [
              `Scores: ${Object.entries(scores)
                .map(([key, value]) => `${key} ${value}`)
                .join('   ·   ')}`,
            ]
          : []),
      ],
      image,
      history: historyTable(gameId, g.history),
    }
  }

  // A PDF with every game played in this room: the games already finished, then the one on the board.
  async function exportAsPdf() {
    if (!playRef.current || !game) return
    setExporting('pdf')
    setExportError('')
    try {
      const rounds = [...finished]
      // The game on the board counts unless it is a finished one that is already in the list.
      if (!(game.winner && recordedCurrent.current)) {
        const image = await captureElement(boardElement(playRef.current), 'JPEG')
        rounds.push(roundOf(game, image, rounds.length + 1))
      }
      const total = rounds.length
      await exportPdf({
        rounds: rounds.map((round, i) => ({
          ...round,
          subtitle: round.subtitle.replace(/^Game \d+/, `Game ${i + 1} of ${total}`),
        })),
        filename: exportName(gameId, 'pdf'),
      })
    } catch {
      setExportError('Couldn’t make the PDF. Try again.')
    } finally {
      setExporting(null)
    }
  }

  async function copyInvite() {
    // The room closes when its only player drops out, such as a phone switching apps to send this link. The link carries
    // the host's time and leaves them their side, so the game is the same if the friend gets here first.
    const params = new URLSearchParams({ room: code })
    const otherSeat = game && seat && seat in game.seats ? Object.keys(game.seats).find((name) => name !== seat) : undefined
    if (otherSeat) params.set('seat', otherSeat)
    if (minutes) params.set('minutes', minutes)
    if (stake) params.set('stake', stake) // the friend still has to accept it before anything is bet
    const link = `${window.location.origin}/games/${gameId}?${params}`
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy this invite link', link)
    }
  }

  // Copies just the room code, for reading out or typing into "Have a code?" in the lobby.
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setCodeCopied(true)
      window.setTimeout(() => setCodeCopied(false), 2000)
    } catch {
      window.prompt('Copy this room code', code)
    }
  }

  const context = (game: State): TableContext<State> => ({
    game,
    myId: user?.id,
    seated,
    players,
    send: safeSend,
  })

  if (status === 'failed') {
    return (
      <div className={styles.lobby}>
        <Link to={`/games/${gameId}`} className={styles.back}>
          <BackArrow /> {title}
        </Link>
        <h1>Can’t join this game</h1>
        <p className={styles.lede} role="alert">
          {failure}
        </p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    )
  }

  // What went wrong, "Play again" and who is watching: under the board, or at the foot of the column in the wide layout.
  const notices = game && (
    <div className={styles.under} aria-live="polite" data-export-skip="">
      {wide && status === 'reconnecting' && <p className={styles.muted}>Reconnecting…</p>}
      {wide && !inviting && copied && <p className={styles.muted}>Invite link copied.</p>}
      {moveError || notice || exportError ? (
        <p className={styles.problem}>{moveError || notice || exportError}</p>
      ) : null}
      {!wide && game.winner && seated && <Button onClick={() => safeSend({ type: 'rematch' })}>Play again</Button>}
      {!seated && <p className={styles.muted}>You’re watching this game.</p>}
      {watching > 0 && seated && <p className={styles.muted}>{watching} watching</p>}
    </div>
  )

  const menu = wide && (
    <TableMenu
      busy={exporting !== null}
      down={!!game?.winner}
      items={[
        ...menuItems,
        ...(has3d
          ? [
              view === 'standard'
                ? { label: 'Switch to 3D board', onClick: () => setView('3d') }
                : { label: 'Switch to 2D board', onClick: () => setView('standard') },
            ]
          : []),
        ...(againstBot ? [] : [{ label: 'Copy invite link', onClick: copyInvite }]),
        { label: 'Save screenshot', onClick: exportScreenshot },
        { label: 'Save PDF', onClick: exportAsPdf },
      ]}
    />
  )

  const chatView = (
    <ChatView
      label="Game chat"
      lines={lines}
      maxLength={500}
      placeholder="Say something"
      emptyText="No messages yet."
      disabled={status !== 'open'}
      note={status === 'reconnecting' ? 'Reconnecting…' : ''}
      quickReplies={QUICK_REPLIES}
      onSend={(text) => safeSend({ type: 'chat', text })}
    />
  )

  return (
    <div className={styles.table} data-wide={wide ? '' : undefined} data-view={view}>
      {!isFullscreen && resultCard(false)}
      <div className={styles.top}>
        <Link to={`/games/${gameId}`} className={styles.back}>
          <BackArrow /> Leave game
        </Link>
        {/* The room code is always on show, except in the wide layout, where the invite panel has it. */}
        {!wide && (
          <div className={styles.invite} data-export-skip="">
            <button
              type="button"
              className={styles.code}
              onClick={copyCode}
              aria-label={`Room code ${code.split('').join(' ')}. Press to copy.`}
              title="Copy room code"
            >
              <span className={styles.codeLabel}>{codeCopied ? 'Copied' : 'Room code'}</span>
              <span className={styles.codeValue}>{code}</span>
            </button>
            {!bot && (
              <Button variant="secondary" onClick={copyInvite}>
                {copied ? 'Link copied' : 'Copy invite link'}
              </Button>
            )}
          </div>
        )}
        {game && !wide && (
          <div className={styles.exports} data-export-skip="">
            {actions?.(context(game))}
            <button
              type="button"
              className={styles.exportButton}
              aria-label="Export screenshot"
              title="Export screenshot"
              disabled={exporting !== null}
              data-busy={exporting === 'png' ? '' : undefined}
              onClick={exportScreenshot}
            >
              <svg {...exportIconProps}>
                <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </button>
            <button
              type="button"
              className={styles.exportButton}
              aria-label="Export PDF"
              title="Export PDF"
              disabled={exporting !== null}
              data-busy={exporting === 'pdf' ? '' : undefined}
              onClick={exportAsPdf}
            >
              <svg {...exportIconProps}>
                <path d="M7 3h7l4 4v14H7z" />
                <path d="M14 3v4h4M9.5 13h5M9.5 16.5h5" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <div
        className={styles.cols}
        data-side={wide ? 'right' : undefined}
        data-players={wide && game ? '' : undefined}
        data-inviting={inviting ? '' : undefined}
      >
        {wide && game && <div className={styles.playerTop}>{top?.(context(game))}</div>}
        {!wide && game && scores && (
          <aside className={styles.side} aria-label={sideTitle ?? 'Side panel'}>
            {sideTitle && <h2 className={[styles.chatTitle, styles.sideTitle].join(' ')}>{sideTitle}</h2>}
            {scores(context(game))}
          </aside>
        )}

        <section
          className={styles.play}
          aria-label="Game"
          ref={playRef}
          data-view={view}
          data-wide={wide ? '' : undefined}
        >
          {!game ? (
            <p className={styles.status} aria-live="polite">
              {status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}
            </p>
          ) : (
            <>
              <TableViewContext.Provider
                value={{
                  gameId,
                  view,
                  setView,
                  game,
                  myId: user?.id,
                  send: safeSend,
                  chat: lines,
                  onChat: (text) => safeSend({ type: 'chat', text }),
                  chatDisabled: status !== 'open',
                  resultCard: resultCard(true),
                }}
              >
                {children(context(game))}
              </TableViewContext.Provider>
              {!wide && notices}
            </>
          )}
        </section>

        {wide && game && <div className={styles.playerBottom}>{bottom?.(context(game))}</div>}

        {wide ? (
          game && (
            <aside className={styles.column} aria-label="Game panel">
              {inviting ? (
                <InvitePanel
                  code={code}
                  codeCopied={codeCopied}
                  linkCopied={copied}
                  onCopyCode={copyCode}
                  onCopyLink={copyInvite}
                />
              ) : (
                <>
                  {statusLine?.(context(game), { menu, savePdf: exportAsPdf, saving: exporting === 'pdf' })}
                  <SideTabs
                    chatOpen={chatOpen && !againstBot}
                    onChatOpen={showChat}
                    unread={unread}
                    title={panelTitle}
                    panel={scores?.(context(game))}
                    chat={againstBot ? null : chatView}
                  />
                </>
              )}
              {notices}
              {!inviting && !game.winner && (
                <div className={styles.actions}>
                  {actions?.(context(game))}
                  {menu}
                </div>
              )}
            </aside>
          )
        ) : chatOpen ? (
          <section className={styles.chatBox} aria-label="Game chat">
            <div className={styles.chatHead}>
              <div className={styles.chatHeadText}>
                <h2 className={styles.chatHeadTitle}>Chat</h2>
                <p className={styles.chatHeadSub}>
                  <span className={styles.onlineDot} aria-hidden="true" />
                  {players.length} in the room
                </p>
              </div>
              <button
                type="button"
                className={styles.chatCollapse}
                onClick={() => showChat(false)}
                aria-label="Hide chat"
              >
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
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
            <div className={styles.chatBody}>
              {chatView}
            </div>
          </section>
        ) : (
          <button type="button" className={styles.chatFab} onClick={() => showChat(true)}>
            Chat
            {unread > 0 && (
              <span className={styles.chatBadge} aria-label={`${unread} new`}>
                {unread}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  )
}

// One-tap messages in the game chat's emoji panel.
const QUICK_REPLIES = ['Good luck!', 'Good game!', 'Nice move!', 'Well played', 'Oops!', 'Rematch?']

export type ScoreEntry = { label: string; value: number; active?: boolean }

/** A row of score tiles. The tile for whoever's turn it is gets highlighted. */
export function ScoreBoard({ entries }: { entries: ScoreEntry[] }) {
  return (
    <dl className={styles.scores}>
      {entries.map((entry) => (
        <div key={entry.label} className={entry.active ? styles.activeScore : undefined}>
          <dt>{entry.label}</dt>
          <dd>{entry.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** "Ada (you)", "Bo", or "Waiting…" for a seat. */
export function seatName(seat: Seat, myId: string | undefined): string {
  if (!seat) return 'Waiting…'
  const name = seat.username ?? 'Player'
  return seat.id === myId ? `${name} (you)` : name
}

const exportIconProps = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const
