import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../components/Button'
import { bpt, formatBpt, type Balances, type FriendLoan } from '../../lib/bpt'
import { useFriendLists } from '../friends/useFriendLists'
import { AmountEntry, quickAmounts } from './AmountEntry'
import styles from './BankPage.module.css'
import { useBankCall } from './useBankCall'
import { useWallet } from './WalletProvider'

const REFRESH_MS = 10000 // a friend can ask or answer at any time

type Source = 'bank' | 'friend'

/** Loans: from the Bank of Board Playable, with interest, or from a friend who agrees to it, without. Requests
 *  from friends waiting on this player come first, whichever is chosen. */
export function Loans({ balances }: { balances: Balances }) {
  const [params, setParams] = useSearchParams()
  const source: Source = params.get('from') === 'friend' ? 'friend' : 'bank'
  const { reload } = useWallet()
  const waiting = balances.friend_loans.filter((l) => l.role === 'lender' && l.status === 'asked')

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload()
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  return (
    <div className={styles.loans}>
      {waiting.length > 0 && (
        <section className={styles.requests} aria-labelledby="requests-title">
          <h2 id="requests-title" className={styles.panelTitle}>
            Asking you for a loan
          </h2>
          <ul className={styles.rows}>
            {waiting.map((loan) => (
              <Request key={loan.id} loan={loan} bank={balances.bank} />
            ))}
          </ul>
        </section>
      )}

      <div className={styles.kinds} role="group" aria-label="Borrow from">
        {(['bank', 'friend'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={styles.kind}
            aria-pressed={s === source}
            onClick={() => setParams(s === 'friend' ? { from: 'friend' } : {}, { replace: true })}
          >
            {s === 'bank' ? 'From the bank' : 'From a friend'}
          </button>
        ))}
      </div>

      {source === 'bank' ? <BankLoan balances={balances} /> : <FriendLoans balances={balances} />}
    </div>
  )
}

function Request({ loan, bank }: { loan: FriendLoan; bank: number }) {
  const [error, setError] = useState('')
  const { busy, run } = useBankCall()

  return (
    <li className={styles.request}>
      <p>
        <span className={styles.rowTitle}>{loan.name}</span> asks to borrow <strong>{formatBpt(loan.amount)}</strong>.
        They pay it back from their bank, with no interest.
      </p>
      {loan.amount > bank && <p className={styles.note}>Your bank holds {formatBpt(bank)}, too little to lend this.</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.requestActions}>
        <Button disabled={loan.amount > bank} loading={busy} onClick={async () => setError(await run(() => bpt.answerFriend(loan.id, true)))}>
          Lend {formatBpt(loan.amount)}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={async () => setError(await run(() => bpt.answerFriend(loan.id, false)))}>
          Decline
        </Button>
      </div>
    </li>
  )
}

function BankLoan({ balances }: { balances: Balances }) {
  const [mode, setMode] = useState<'borrow' | 'repay'>('borrow')
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const { busy, run } = useBankCall()
  const { loan, loan_limit: limit } = balances
  const room = Math.max(0, limit - loan)
  const most = mode === 'borrow' ? room : Math.min(loan, balances.bank)
  const amount = typed ? Number(typed) : 0

  async function submit(event: FormEvent) {
    event.preventDefault()
    setDone('')
    if (!amount) return setError(`Enter how many BPT to ${mode}.`)
    const failed = await run(() => (mode === 'borrow' ? bpt.borrow(amount) : bpt.repay(amount)))
    setError(failed)
    if (failed) return
    setDone(mode === 'borrow' ? `${formatBpt(amount)} is in your bank.` : `You repaid ${formatBpt(amount)}.`)
    setTyped('')
    if (mode === 'repay' && amount === loan) setMode('borrow')
  }

  return (
    <>
      <section className={styles.owed} aria-label="Bank loan">
        <p className={styles.heroLabel}>You owe the bank</p>
        <p className={styles.owedAmount}>{formatBpt(loan)}</p>
        <div
          className={styles.meter}
          role="meter"
          aria-label="Loan limit used"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={Math.min(loan, limit)}
        >
          <span style={{ width: `${Math.min(100, (loan / limit) * 100)}%` }} />
        </div>
        <p className={styles.note}>
          {formatBpt(room)} more can be borrowed, up to {formatBpt(limit)} in all.
        </p>
        <p className={styles.note}>
          What you owe grows by {balances.loan_interest_percent}% at the end of each whole day, rounded up to a whole BPT.
        </p>
      </section>

      {done && (
        <p className={styles.done} role="status">
          {done}
        </p>
      )}

      <form className={styles.panel} onSubmit={submit} noValidate>
        <div className={styles.kinds} role="group" aria-label="What to do">
          {(['borrow', 'repay'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={styles.kind}
              aria-pressed={m === mode}
              disabled={m === 'repay' && loan === 0}
              onClick={() => {
                setMode(m)
                setError('')
              }}
            >
              {m === 'borrow' ? 'Borrow' : 'Repay'}
            </button>
          ))}
        </div>
        <AmountEntry
          value={typed}
          onChange={(digits) => {
            setTyped(digits)
            setError('')
          }}
          error={error}
          quick={quickAmounts(mode === 'borrow' ? [500, 1000, 2500] : [100, 500, 1000], most)}
          most={most}
        />
        {mode === 'repay' && balances.bank < loan && (
          <p className={styles.note}>Repayments come from your bank. Deposit from your wallet to repay more.</p>
        )}
        <Button type="submit" block loading={busy}>
          {mode === 'borrow' ? 'Borrow' : 'Repay'}
          {amount ? ` ${formatBpt(amount)}` : ''}
        </Button>
      </form>
    </>
  )
}

function FriendLoans({ balances }: { balances: Balances }) {
  const loans = balances.friend_loans
  const current = loans.filter((l) => l.status === 'open' || (l.status === 'asked' && l.role === 'borrower'))
  const past = loans.filter((l) => l.status !== 'open' && l.status !== 'asked')

  return (
    <>
      {current.length > 0 && (
        <section className={styles.panel} aria-labelledby="friend-loans-title">
          <h2 id="friend-loans-title" className={styles.panelTitle}>
            Your loans with friends
          </h2>
          <ul className={styles.rows}>
            {current.map((loan) => (
              <OpenLoan key={loan.id} loan={loan} bank={balances.bank} />
            ))}
          </ul>
        </section>
      )}

      <AskFriend balances={balances} />

      {past.length > 0 && (
        <section className={styles.panel} aria-labelledby="past-loans-title">
          <h2 id="past-loans-title" className={styles.panelTitle}>
            Finished
          </h2>
          <ul className={styles.rows}>
            {past.map((loan) => (
              <li key={loan.id} className={styles.loanRow}>
                <span className={styles.rowText}>
                  <span className={styles.rowTitle}>{loan.name}</span>
                  <span className={styles.note}>{pastLine(loan)}</span>
                </span>
                <span className={styles.loanAmount}>{formatBpt(loan.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function pastLine(loan: FriendLoan): string {
  const yours = loan.role === 'borrower'
  if (loan.status === 'repaid') return yours ? 'You repaid them' : 'They repaid you'
  if (loan.status === 'declined') return yours ? 'They said no' : 'You said no'
  return yours ? 'You took back the request' : 'They took back the request'
}

function OpenLoan({ loan, bank }: { loan: FriendLoan; bank: number }) {
  const [repaying, setRepaying] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const { busy, run } = useBankCall()
  const most = Math.min(loan.owed, bank)
  const amount = typed ? Number(typed) : 0

  async function repay(event: FormEvent) {
    event.preventDefault()
    if (!amount) return setError('Enter how many BPT to repay.')
    const failed = await run(() => bpt.repayFriend(loan.id, amount))
    setError(failed)
    if (failed) return
    setRepaying(false)
    setTyped('')
  }

  const line =
    loan.status === 'asked'
      ? `Waiting for them to agree to ${formatBpt(loan.amount)}`
      : loan.role === 'borrower'
        ? `You owe them, of ${formatBpt(loan.amount)} borrowed`
        : `Owes you, of ${formatBpt(loan.amount)} lent`

  return (
    <li className={styles.loanItem}>
      <div className={styles.loanRow}>
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>{loan.name}</span>
          <span className={styles.note}>{line}</span>
        </span>
        {loan.status === 'open' && <span className={styles.loanAmount}>{formatBpt(loan.owed)}</span>}
        {loan.status === 'asked' && (
          <Button variant="secondary" loading={busy} onClick={async () => setError(await run(() => bpt.cancelFriend(loan.id)))}>
            Cancel
          </Button>
        )}
        {loan.status === 'open' && loan.role === 'borrower' && !repaying && (
          <Button variant="secondary" onClick={() => setRepaying(true)}>
            Repay
          </Button>
        )}
      </div>
      {repaying && (
        <form className={styles.transfer} onSubmit={repay} noValidate>
          <AmountEntry
            value={typed}
            onChange={(digits) => {
              setTyped(digits)
              setError('')
            }}
            error={error}
            quick={quickAmounts([100, 500, 1000], most)}
            most={most}
          />
          <Button type="submit" block loading={busy}>
            Repay {loan.name}
            {amount ? ` ${formatBpt(amount)}` : ''}
          </Button>
          <Button type="button" variant="quiet" block disabled={busy} onClick={() => setRepaying(false)}>
            Cancel
          </Button>
        </form>
      )}
      {!repaying && error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </li>
  )
}

function AskFriend({ balances }: { balances: Balances }) {
  const { lists, error: listError } = useFriendLists()
  const [friendId, setFriendId] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const { busy, run } = useBankCall()
  const busyWith = new Set(balances.friend_loans.filter((l) => l.status === 'asked' || l.status === 'open').map((l) => l.friend))
  const friends = lists?.friends ?? []
  const chosen = friends.find((f) => f.userId === friendId)
  const amount = typed ? Number(typed) : 0

  async function submit(event: FormEvent) {
    event.preventDefault()
    setDone('')
    if (!chosen) return setError('Choose a friend to ask.')
    if (!amount) return setError('Enter how many BPT to ask for.')
    const failed = await run(() => bpt.askFriend(chosen.userId, amount))
    setError(failed)
    if (failed) return
    setDone(`Asked ${chosen.username} for ${formatBpt(amount)}. It shows above until they answer.`)
    setTyped('')
    setFriendId(null)
  }

  return (
    <section className={styles.panel} aria-labelledby="ask-title">
      <h2 id="ask-title" className={styles.panelTitle}>
        Ask a friend
      </h2>
      <p className={styles.note}>Your friend gets the request on their Loans screen. Nothing moves until they agree, and there is no interest.</p>
      {done && (
        <p className={styles.done} role="status">
          {done}
        </p>
      )}
      {listError && <p className={styles.error}>{listError}</p>}
      {lists && friends.length === 0 && <p className={styles.note}>Add friends on the Friends tab to ask them for a loan.</p>}
      {friends.length > 0 && (
        <form className={styles.transfer} onSubmit={submit} noValidate>
          <ul className={styles.friendPick} aria-label="Friend to ask">
            {friends.map((f) => (
              <li key={f.userId}>
                <button
                  type="button"
                  className={styles.friend}
                  aria-pressed={f.userId === friendId}
                  disabled={busyWith.has(f.userId)}
                  onClick={() => {
                    setFriendId(f.userId)
                    setError('')
                  }}
                >
                  <span className={styles.friendMark} aria-hidden="true">
                    {f.username.slice(0, 1).toUpperCase()}
                  </span>
                  <span className={styles.rowText}>
                    <span className={styles.rowTitle}>{f.username}</span>
                    {busyWith.has(f.userId) && <span className={styles.note}>Already has a loan with you</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <AmountEntry
            value={typed}
            onChange={(digits) => {
              setTyped(digits)
              setError('')
            }}
            error={error}
            quick={[500, 1000, 2500].map((n) => ({ label: n.toLocaleString('en-US'), amount: n }))}
            most={Infinity}
          />
          <Button type="submit" block loading={busy}>
            {chosen ? `Ask ${chosen.username}` : 'Ask'}
            {amount ? ` for ${formatBpt(amount)}` : ''}
          </Button>
        </form>
      )}
    </section>
  )
}
