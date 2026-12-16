// Bet mode helpers shared by the games that can be played for BPT (chess, tic-tac-toe). The server holds and pays
// the stakes; see backend/app/betting.py and docs/BETTING_PLAN.md.
import { useEffect, useState } from 'react'
import { bpt, formatBpt, type BetQuote } from '../../lib/bpt'

/** Quick picks for a stake, within the server's limits (10 to 1,000 BPT). */
export const STAKES = [50, 100, 250, 500, 1000]

/** A bet room as the server sends it, with `Seat` the game's sides ("white"/"black", "X"/"O"). */
export type Bet<Seat extends string> = {
  stake: number
  /** Against the computer: the house pays a win. */
  house: boolean
  /** The sides that have agreed to the stake. */
  accepted: Seat[]
  /** True while the stakes are held for the round in play. */
  held: boolean
  /** What winning pays on top of the stake. */
  win: number
  /** What the house keeps from a friend game's pot. */
  fee: number
  /** BPT each side won (+) or lost (-) in the round that just ended. */
  result: Partial<Record<Seat, number>> | null
}

export type Quote = { data: BetQuote | null; error: string }

/** What the chosen bet pays, from the server, which knows the player's rating and wallet. */
export function useBetQuote(betting: boolean, stake: number, bot: string | undefined, game: string): Quote {
  const [quote, setQuote] = useState<Quote>({ data: null, error: '' })
  useEffect(() => {
    if (!betting) return undefined
    let alive = true
    setQuote({ data: null, error: '' })
    bpt.betQuote(stake, bot, game).then(
      (data) => alive && setQuote({ data, error: '' }),
      () => alive && setQuote({ data: null, error: 'Can’t reach the bank. Try again in a moment.' }),
    )
    return () => {
      alive = false
    }
  }, [betting, stake, bot, game])
  return quote
}

/** "Win +475 · lose 250 · draw: stake back", and the fee, against a friend; against the computer, a loss includes
 *  leaving mid-game. */
export function betHint({ data }: Quote, stake: number, againstComputer: boolean): string {
  if (!data) return 'Loading…'
  const lose = againstComputer ? 'lose or leave' : 'lose'
  const fee = data.fee ? ` · ${formatBpt(data.fee)} BPT fee from the pot` : ''
  return `Win +${formatBpt(data.win)} · ${lose} ${formatBpt(stake)} · draw: stake back${fee}`
}

/** "Win +475 · Lose −250 · Draw: stake back": what a bet pays, the way every bet screen says it. */
export function betTerms(bet: Bet<string>): string {
  const lose = bet.house ? 'Lose or leave' : 'Lose'
  return `Win +${formatBpt(bet.win)} · ${lose} −${formatBpt(bet.stake)} · Draw: stake back`
}

/** What the round just played did to the player's wallet. */
export function betResult(change: number, stake: number): string {
  if (change > 0) return `You won ${formatBpt(change)} BPT.`
  if (change < 0) return `You lost ${formatBpt(-change)} BPT.`
  return `Your ${formatBpt(stake)} BPT stake is back in your wallet.`
}
