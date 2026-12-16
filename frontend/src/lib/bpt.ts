import { api } from './api'

// BPT, the play tokens. The API keeps them (backend/app/bpt.py): a bank, savings and a wallet per player. Games
// only use the wallet, and only from server code, so there is nothing here for a game to move BPT itself.

export type Balances = {
  bank: number
  wallet: number
  savings: number
  has_pin: boolean
  /** False while a PIN is set and has not been given. The balances can still be read. */
  open: boolean
  interest_percent: number
  /** Owed to the Bank of Board Playable. */
  loan: number
  /** The most a player can owe the bank at once. */
  loan_limit: number
  loan_interest_percent: number
  /** Newest first. Empty while the bank is locked. */
  friend_loans: FriendLoan[]
}

/** A loan between two friends, as one of them sees it. */
export type FriendLoan = {
  id: string
  /** The friend's user id and username. */
  friend: string
  name: string
  /** This player's side of the loan. */
  role: 'borrower' | 'lender'
  status: 'asked' | 'open' | 'repaid' | 'declined' | 'cancelled'
  /** BPT asked for, and lent once agreed. */
  amount: number
  owed: number
  /** ms since 1970, when it was asked for */
  at: number
}

export type MoveKind =
  | 'withdraw'
  | 'deposit'
  | 'save'
  | 'unsave'
  | 'interest'
  | 'take'
  | 'give'
  | 'borrow'
  | 'repay'
  | 'loan_interest'
  | 'friend_borrow'
  | 'friend_repay'
  | 'friend_lend'
  | 'friend_repaid'
  | 'bet'
  | 'bet_won'
  | 'bet_refund'

export type Move = {
  /** ms since 1970 */
  at: number
  kind: MoveKind
  amount: number
  /** The game's id, for take and give. */
  game?: string
  /** The friend's username, for friend loans. */
  friend?: string
}

export type Transfer = 'withdraw' | 'deposit' | 'save' | 'unsave'
export type Place = 'bank' | 'savings' | 'wallet'

export const TRANSFERS: Record<Transfer, { label: string; from: Place; to: Place }> = {
  withdraw: { label: 'Withdraw', from: 'bank', to: 'wallet' },
  deposit: { label: 'Deposit', from: 'wallet', to: 'bank' },
  save: { label: 'Save', from: 'bank', to: 'savings' },
  unsave: { label: 'Take out savings', from: 'savings', to: 'bank' },
}

export const MOVE_LABELS: Record<MoveKind, string> = {
  withdraw: 'Bank to wallet',
  deposit: 'Wallet to bank',
  save: 'Bank to savings',
  unsave: 'Savings to bank',
  interest: 'Interest paid into savings',
  take: 'Taken by a game',
  give: 'Paid in by a game',
  borrow: 'Borrowed from the bank',
  repay: 'Repaid to the bank',
  loan_interest: 'Added to what you owe the bank',
  friend_borrow: 'Borrowed from a friend',
  friend_repay: 'Repaid to a friend',
  friend_lend: 'Lent to a friend',
  friend_repaid: 'Repaid by a friend',
  bet: 'Bet on a game',
  bet_won: 'Won a bet',
  bet_refund: 'Bet returned',
}

/** Where each kind of move takes BPT from and puts it, with null for outside the player's accounts: a game, the
 *  bank's loan or a friend. Matches KIND_PLACES in bpt.py. */
const KIND_PLACES: Record<MoveKind, [Place | null, Place | null]> = {
  withdraw: ['bank', 'wallet'],
  deposit: ['wallet', 'bank'],
  save: ['bank', 'savings'],
  unsave: ['savings', 'bank'],
  interest: [null, 'savings'],
  take: ['wallet', null],
  give: [null, 'wallet'],
  borrow: [null, 'bank'],
  repay: ['bank', null],
  loan_interest: [null, null],
  friend_borrow: [null, 'bank'],
  friend_repay: ['bank', null],
  friend_lend: ['bank', null],
  friend_repaid: [null, 'bank'],
  bet: ['wallet', null],
  bet_won: [null, 'wallet'],
  bet_refund: [null, 'wallet'],
}

/** What a move does to one place: 1 in, -1 out, 0 for moves that leave it alone. */
export function signFor(kind: MoveKind, place: Place): number {
  const [from, to] = KIND_PLACES[kind]
  return to === place ? 1 : from === place ? -1 : 0
}

export function formatBpt(n: number): string {
  return `${n.toLocaleString('en-US')} BPT`
}

const post = <T>(path: string, body?: object) =>
  api<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined })

/** What a bet would pay, before it is placed: against a friend (no bot) or a bot. */
export type BetQuote = { stake: number; win: number; fee: number; wallet: number; cap_left?: number }

export const bpt = {
  balances: () => api<Balances>('/v1/bpt'),
  betQuote: (stake: number, bot?: string, game = 'chess') =>
    api<BetQuote>(`/v1/bpt/bet-quote?${new URLSearchParams({ game, stake: String(stake), ...(bot ? { bot } : {}) })}`),
  /** Moves for one place, or all when null, from `start` up to but not including `end` (ms). Only the wallet's can be
   *  read while the bank is locked. */
  moves: (place: Place | 'loan' | null, start: number | null, end: number | null) => {
    const query = new URLSearchParams()
    if (place) query.set('place', place)
    if (start !== null) query.set('start', String(start))
    if (end !== null) query.set('end', String(end))
    return api<{ moves: Move[] }>(`/v1/bpt/moves?${query}`)
  },
  transfer: (kind: Transfer, amount: number) => post<Balances>(`/v1/bpt/${kind}`, { amount }),
  unlock: (pin: string) => post<Balances>('/v1/bpt/pin/unlock', { pin }),
  lock: () => post<Balances>('/v1/bpt/pin/lock'),
  setPin: (pin: string, current?: string) => post<Balances>('/v1/bpt/pin/set', { pin, current }),
  removePin: (current: string) => post<Balances>('/v1/bpt/pin/remove', { current }),
  borrow: (amount: number) => post<Balances>('/v1/bpt/loan/borrow', { amount }),
  repay: (amount: number) => post<Balances>('/v1/bpt/loan/repay', { amount }),
  askFriend: (friendId: string, amount: number) => post<Balances>('/v1/bpt/friend-loans', { friend_id: friendId, amount }),
  answerFriend: (id: string, lend: boolean) => post<Balances>(`/v1/bpt/friend-loans/${id}/answer`, { lend }),
  cancelFriend: (id: string) => post<Balances>(`/v1/bpt/friend-loans/${id}/cancel`),
  repayFriend: (id: string, amount: number) => post<Balances>(`/v1/bpt/friend-loans/${id}/repay`, { amount }),
}
