import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../components/Button'
import { GAMES } from '../../games/catalog'
import { bpt, formatBpt, MOVE_LABELS, signFor, type Balances, type Move, type MoveKind, type Place } from '../../lib/bpt'
import styles from './BankPage.module.css'
import { stroke } from './icons'
import { dayLabel, dayValue, PERIODS, rangeOf, type Period } from './period'

const PLACES: { id: Place | null; label: string }[] = [
  { id: null, label: 'All' },
  { id: 'wallet', label: 'Wallet' },
  { id: 'bank', label: 'Bank' },
  { id: 'savings', label: 'Savings' },
]
const PAGE = 25 // moves shown before "Show more"

const IN = 'M12 4v10M8 10l4 4 4-4M5 19h14'
const OUT = 'M12 14V4M8 8l4-4 4 4M5 19h14'
const PERCENT = 'M7 17 17 7M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16 17.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z'

/** Each move as a bank statement line: a title, and a line under it saying where the BPT went. Moves by a game are
 *  titled with the game, and moves with a friend with the friend. */
const GAMEPAD = 'M5 8h14v9H5zM9 12.5h3M10.5 11v3M15 12h.5M16.5 13.5h.5'

const LINES: Record<MoveKind, { title: string; detail: string; icon: ReactNode }> = {
  withdraw: { title: 'Withdraw', detail: MOVE_LABELS.withdraw, icon: <path d="M12 5v12M6.5 11.5 12 17l5.5-5.5" /> },
  deposit: { title: 'Deposit', detail: MOVE_LABELS.deposit, icon: <path d="M12 19V7M6.5 12.5 12 7l5.5 5.5" /> },
  save: { title: 'Save', detail: MOVE_LABELS.save, icon: <path d="M6 10h12v9H6zM9 10V7.5a3 3 0 0 1 6 0V10" /> },
  unsave: { title: 'Take out savings', detail: MOVE_LABELS.unsave, icon: <path d="M6 10h12v9H6zM9 10V7.5a3 3 0 0 1 5.8-1" /> },
  interest: { title: 'Interest', detail: 'Paid into savings', icon: <path d={PERCENT} /> },
  take: { title: 'Game', detail: MOVE_LABELS.take, icon: <path d="M5 8h14v9H5zM9 12.5h3M10.5 11v3M15 12h.5M16.5 13.5h.5" /> },
  give: { title: 'Game', detail: MOVE_LABELS.give, icon: <path d="M5 8h14v9H5zM9 12.5h3M10.5 11v3M15 12h.5M16.5 13.5h.5" /> },
  bet: { title: 'Bet', detail: MOVE_LABELS.bet, icon: <path d={GAMEPAD} /> },
  bet_won: { title: 'Bet', detail: MOVE_LABELS.bet_won, icon: <path d={GAMEPAD} /> },
  bet_refund: { title: 'Bet', detail: MOVE_LABELS.bet_refund, icon: <path d={GAMEPAD} /> },
  borrow: { title: 'Bank loan', detail: MOVE_LABELS.borrow, icon: <path d={IN} /> },
  repay: { title: 'Bank loan', detail: MOVE_LABELS.repay, icon: <path d={OUT} /> },
  loan_interest: { title: 'Loan interest', detail: MOVE_LABELS.loan_interest, icon: <path d={PERCENT} /> },
  friend_borrow: { title: 'Friend', detail: MOVE_LABELS.friend_borrow, icon: <path d={IN} /> },
  friend_repay: { title: 'Friend', detail: MOVE_LABELS.friend_repay, icon: <path d={OUT} /> },
  friend_lend: { title: 'Friend', detail: MOVE_LABELS.friend_lend, icon: <path d={OUT} /> },
  friend_repaid: { title: 'Friend', detail: MOVE_LABELS.friend_repaid, icon: <path d={IN} /> },
}

function gameName(id: string): string {
  return GAMES.find((g) => g.id === id)?.name ?? id
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/** Every move of BPT, for one place or all, over a stretch of time, grouped by day. While the bank is locked only
 *  the wallet's moves can be read. With `limit`, only that many of the latest moves, with no filters. */
export function Activity({ balances, limit }: { balances: Balances; limit?: number }) {
  const [params] = useSearchParams()
  const [chosenPlace, setPlace] = useState<Place | null>(() => PLACES.find((p) => p.id === params.get('place'))?.id ?? 'wallet')
  const [period, setPeriod] = useState<Period>('30')
  const today = dayValue(new Date())
  const [from, setFrom] = useState(() => dayValue(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)))
  const [to, setTo] = useState(today)
  const [moves, setMoves] = useState<Move[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [shown, setShown] = useState(PAGE)

  const place = !balances.open ? 'wallet' : limit ? null : chosenPlace
  const { start, end } = limit ? { start: null, end: null } : rangeOf(period, from, to, new Date())

  // Read again when the filters change, and when any balance does, since a move was then made.
  useEffect(() => {
    let current = true
    setShown(PAGE)
    bpt.moves(place, start, end).then(
      (out) => {
        if (!current) return
        setMoves(out.moves)
        setFailed(false)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [place, start, end, balances.bank, balances.savings, balances.wallet])

  const totals = useMemo(() => {
    if (!moves || !place) return null
    let into = 0
    let out = 0
    for (const m of moves) {
      const sign = signFor(m.kind, place)
      if (sign > 0) into += m.amount
      if (sign < 0) out += m.amount
    }
    return { into, out }
  }, [moves, place])

  const days = useMemo(() => {
    const now = new Date()
    const groups: { label: string; moves: Move[] }[] = []
    for (const m of moves?.slice(0, limit ?? shown) ?? []) {
      const label = dayLabel(m.at, now)
      if (groups.at(-1)?.label !== label) groups.push({ label, moves: [] })
      groups.at(-1)!.moves.push(m)
    }
    return groups
  }, [moves, shown, limit])

  return (
    <div className={styles.activity}>
      {!limit && (
        <div className={styles.filters}>
          <div className={styles.chips} role="group" aria-label="Account">
            {PLACES.map((p) => (
              <button
                key={p.label}
                type="button"
                className={styles.chip}
                aria-pressed={p.id === place}
                disabled={!balances.open && p.id !== 'wallet'}
                onClick={() => setPlace(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className={styles.chips} role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button key={p.id} type="button" className={styles.chip} aria-pressed={p.id === period} onClick={() => setPeriod(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!limit && period === 'custom' && (
        <div className={styles.dates}>
          <label className={styles.date}>
            <span>From</span>
            <input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className={styles.date}>
            <span>To</span>
            <input type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      )}

      {!limit && !balances.open && <p className={styles.note}>Enter your PIN to see your bank and savings.</p>}

      {failed ? (
        <p className={styles.error}>Couldn’t load your activity. Try again in a moment.</p>
      ) : moves === null ? null : (
        <>
          {!limit && (
            <dl className={styles.summary}>
              <div>
                <dt>Moves</dt>
                <dd>{moves.length.toLocaleString('en-US')}</dd>
              </div>
              {totals && (
                <>
                  <div>
                    <dt>In</dt>
                    <dd>{formatBpt(totals.into)}</dd>
                  </div>
                  <div>
                    <dt>Out</dt>
                    <dd>{formatBpt(totals.out)}</dd>
                  </div>
                </>
              )}
            </dl>
          )}

          {moves.length === 0 ? (
            <p className={styles.note}>{limit ? 'Nothing has moved yet.' : 'No moves in this period.'}</p>
          ) : (
            <div className={styles.days}>
              {days.map((day) => (
                <section key={day.label} aria-label={day.label}>
                  <h3 className={styles.day}>{day.label}</h3>
                  <ul className={styles.moves}>
                    {day.moves.map((m, i) => {
                      const sign = place ? signFor(m.kind, place) : 0
                      return (
                        <li key={`${m.at}-${i}`} className={styles.move}>
                          <span className={styles.moveIcon}>
                            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                              <g {...stroke}>{LINES[m.kind].icon}</g>
                            </svg>
                          </span>
                          <span className={styles.moveWhat}>
                            <span className={styles.moveTitle}>{m.game ? gameName(m.game) : (m.friend ?? LINES[m.kind].title)}</span>
                            <span className={styles.moveDetail}>{LINES[m.kind].detail}</span>
                          </span>
                          <span className={styles.moveEnd}>
                            <span className={styles.moveAmount} data-sign={sign > 0 ? 'in' : sign < 0 ? 'out' : undefined}>
                              {sign > 0 ? '+' : sign < 0 ? '−' : ''}
                              {formatBpt(m.amount)}
                            </span>
                            <span className={styles.moveTime}>{time(m.at)}</span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {!limit && moves.length > shown && (
            <Button variant="secondary" block onClick={() => setShown(shown + PAGE)}>
              Show more
            </Button>
          )}
          {!limit && <p className={styles.note}>The bank keeps your last 500 moves.</p>}
        </>
      )}
    </div>
  )
}
