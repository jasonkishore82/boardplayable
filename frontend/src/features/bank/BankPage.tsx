import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, NavLink, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/Button'
import { bpt, formatBpt, TRANSFERS, type Balances, type FriendLoan, type Place, type Transfer } from '../../lib/bpt'
import { Activity } from './Activity'
import { AmountEntry, quickAmounts } from './AmountEntry'
import { Loans } from './Loans'
import styles from './BankPage.module.css'
import { stroke } from './icons'
import { PinBoxes, Security } from './Security'
import { useBankCall } from './useBankCall'
import { useWallet } from './WalletProvider'

const QUICK = [100, 500, 1000]

type SectionId = 'overview' | 'transfer' | 'loans' | 'activity' | 'security'

const SECTIONS: { id: SectionId; label: string; icon: ReactNode }[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: (
      <g {...stroke}>
        <rect x="4" y="5" width="16" height="14" rx="1.5" />
        <path d="M4 10h16M9 14.5h2" />
      </g>
    ),
  },
  {
    id: 'transfer',
    label: 'Transfer',
    icon: (
      <g {...stroke}>
        <path d="M5 8.5h13M14.5 5 18 8.5 14.5 12" />
        <path d="M19 15.5H6M9.5 12 6 15.5 9.5 19" />
      </g>
    ),
  },
  {
    id: 'loans',
    label: 'Loans',
    icon: (
      <g {...stroke}>
        <ellipse cx="12" cy="7" rx="7" ry="2.5" />
        <path d="M5 7v5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V7M5 12v5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-5" />
      </g>
    ),
  },
  {
    id: 'activity',
    label: 'Activity',
    icon: (
      <g {...stroke}>
        <path d="M9 6.5h11M9 12h11M9 17.5h11" />
        <path d="M4.5 6.5h.5M4.5 12h.5M4.5 17.5h.5" />
      </g>
    ),
  },
  {
    id: 'security',
    label: 'Security',
    icon: (
      <g {...stroke}>
        <rect x="5" y="10.5" width="14" height="9.5" rx="1.5" />
        <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      </g>
    ),
  },
]

const pathOf = (id: SectionId) => (id === 'overview' ? '/bank' : `/bank/${id}`)

/** /bank and /bank/<section>: the player's BPT, with the bank's own menu down the side. */
export function BankPage() {
  const { section = 'overview' } = useParams()
  const { balances, failed, reload } = useWallet()
  const current = SECTIONS.find((s) => s.id === section)
  if (!current) return <Navigate to="/bank" replace />

  return (
    <div className={styles.page} data-section={current.id}>
      <nav className={styles.side} aria-label="Bank">
        <p className={styles.sideTitle}>Bank</p>
        <ul className={styles.sideList}>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <NavLink to={pathOf(s.id)} end className={styles.sideLink}>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  {s.icon}
                </svg>
                <span>{s.label}</span>
                <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M9 5l7 7-7 7" {...stroke} />
                </svg>
              </NavLink>
            </li>
          ))}
        </ul>
        {balances?.has_pin && <p className={styles.sideNote}>{balances.open ? 'Unlocked' : 'Locked'}</p>}
      </nav>

      <div className={styles.content}>
        {/* Phones only: the sections open as their own screens, with a way back to the Bank's home. */}
        <Link to="/bank" className={styles.back}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M15 5l-7 7 7 7" {...stroke} />
          </svg>
          Bank
        </Link>
        <h1 className={styles.title}>{current.label}</h1>
        {failed ? (
          <div className={styles.panel}>
            <p className={styles.note}>Couldn’t reach the bank. Try again in a moment.</p>
            <Button variant="secondary" onClick={() => void reload()}>
              Try again
            </Button>
          </div>
        ) : (
          balances && <Section id={current.id} balances={balances} />
        )}
      </div>
    </div>
  )
}

function Section({ id, balances }: { id: SectionId; balances: Balances }) {
  if (id === 'overview') return <Overview balances={balances} />
  if (id === 'loans' && balances.open) return <Loans balances={balances} />
  if (id === 'activity') {
    return (
      <div className={styles.panel}>
        <Activity balances={balances} />
      </div>
    )
  }
  return (
    <div className={styles.panel} data-narrow>
      {!balances.open ? <Unlock /> : id === 'transfer' ? <TransferForm balances={balances} /> : <Security hasPin={balances.has_pin} />}
    </div>
  )
}

const ACCOUNTS: { id: Place; name: string; about: (b: Balances) => string; icon: string }[] = [
  { id: 'wallet', name: 'Wallet', about: () => 'Games play from this', icon: 'M4.5 7.5h15v11h-15zM4.5 7.5l11-3v3M15.5 13h1' },
  { id: 'bank', name: 'Bank', about: () => 'Where your BPT are kept', icon: 'M4 9.5 12 5l8 4.5M6 10v7M10 10v7M14 10v7M18 10v7M4 19.5h16' },
  {
    id: 'savings',
    name: 'Savings',
    about: (b) => `Earns ${b.interest_percent}% a day`,
    icon: 'M5 12.5a7 5.5 0 1 0 14 0 7 5.5 0 1 0-14 0M9 7.5 8 4.5l3 1.8M15.5 12h.5M12 18v2M8.5 17.5 8 20M15.5 17.5l.5 2.5',
  },
]

const ACTIONS: { kind: Transfer; label: string; icon: ReactNode }[] = [
  { kind: 'withdraw', label: 'Withdraw', icon: <path d="M12 5v12M6.5 11.5 12 17l5.5-5.5M5 20h14" /> },
  { kind: 'deposit', label: 'Deposit', icon: <path d="M12 19V7M6.5 12.5 12 7l5.5 5.5M5 4h14" /> },
  { kind: 'save', label: 'Save', icon: <path d="M6 9.5h12V19H6zM9 9.5V7a3 3 0 0 1 6 0v2.5M12 13v2.5" /> },
  { kind: 'unsave', label: 'Take out', icon: <path d="M6 9.5h12V19H6zM9 9.5V7a3 3 0 0 1 5.8-1M12 13v2.5" /> },
]

/** What is owed on open friend loans on one side of them. */
function owed(balances: Balances, role: FriendLoan['role']): number {
  return balances.friend_loans.filter((l) => l.role === role && l.status === 'open').reduce((sum, l) => sum + l.owed, 0)
}

function Overview({ balances }: { balances: Balances }) {
  const total = balances.bank + balances.savings + balances.wallet
  const asking = balances.friend_loans.filter((l) => l.role === 'lender' && l.status === 'asked').length
  return (
    <>
      <section className={styles.hero} aria-label="Total balance">
        <div className={styles.heroSum}>
          <p className={styles.heroLabel}>Total balance</p>
          <p className={styles.heroTotal}>{formatBpt(total)}</p>
          <p className={styles.heroNote}>Play tokens with no cash value</p>
        </div>
        <div className={styles.heroActions}>
          {ACTIONS.map((a) => (
            <Link key={a.kind} to={`/bank/transfer?kind=${a.kind}`} className={styles.heroAction}>
              <span className={styles.heroIcon}>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <g {...stroke}>{a.icon}</g>
                </svg>
              </span>
              {a.label}
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="accounts-title" className={styles.accountsBlock}>
        <h2 id="accounts-title" className={styles.panelTitle}>
          Accounts
        </h2>
        <ul className={styles.accounts}>
          {ACCOUNTS.map((a) => (
            <li key={a.id}>
              <Link to={`/bank/activity?place=${a.id}`} className={styles.account}>
                <span className={styles.accountHead}>
                  <span className={styles.accountIcon}>
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path d={a.icon} {...stroke} />
                    </svg>
                  </span>
                  {a.name}
                </span>
                <span className={styles.accountAmount}>{formatBpt(balances[a.id])}</span>
                <span className={styles.note}>{a.about(balances)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.glance}>
        <section className={styles.panel} aria-labelledby="savings-title">
          <h2 id="savings-title" className={styles.panelTitle}>
            Savings
          </h2>
          <dl className={styles.facts}>
            <div>
              <dt>Rate</dt>
              <dd>{balances.interest_percent}% a day</dd>
            </div>
            <div>
              <dt>Next day’s interest</dt>
              <dd>{formatBpt(Math.floor((balances.savings * balances.interest_percent) / 100))}</dd>
            </div>
          </dl>
          <p className={styles.note}>Paid for each full day the BPT stay saved.</p>
          <Link to="/bank/transfer?kind=save" className={styles.more}>
            Save more
          </Link>
        </section>

        <section className={styles.panel} aria-labelledby="loans-title">
          <h2 id="loans-title" className={styles.panelTitle}>
            Loans
          </h2>
          <dl className={styles.facts}>
            <div>
              <dt>Owed to the bank</dt>
              <dd>{formatBpt(balances.loan)}</dd>
            </div>
            {balances.open && (
              <>
                <div>
                  <dt>Owed to friends</dt>
                  <dd>{formatBpt(owed(balances, 'borrower'))}</dd>
                </div>
                <div>
                  <dt>Friends owe you</dt>
                  <dd>{formatBpt(owed(balances, 'lender'))}</dd>
                </div>
              </>
            )}
          </dl>
          {asking > 0 && (
            <p className={styles.note}>
              {asking === 1 ? 'A friend is' : `${asking} friends are`} asking you for a loan.
            </p>
          )}
          <Link to="/bank/loans" className={styles.more}>
            {asking > 0 ? 'Answer' : 'Borrow or repay'}
          </Link>
        </section>

        <section className={styles.panel} aria-labelledby="security-title">
          <h2 id="security-title" className={styles.panelTitle}>
            Security
          </h2>
          <dl className={styles.facts}>
            <div>
              <dt>PIN</dt>
              <dd>{balances.has_pin ? 'On' : 'Off'}</dd>
            </div>
            {balances.has_pin && (
              <div>
                <dt>Bank</dt>
                <dd>{balances.open ? 'Unlocked' : 'Locked'}</dd>
              </div>
            )}
          </dl>
          <Link to="/bank/security" className={styles.more}>
            {balances.has_pin ? 'Manage PIN' : 'Set up a PIN'}
          </Link>
        </section>
      </div>

      <section className={styles.panel} aria-label="Recent activity">
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Recent activity</h2>
          <Link to="/bank/activity" className={styles.more}>
            See all
          </Link>
        </div>
        <Activity balances={balances} limit={8} />
      </section>
    </>
  )
}

const NAMES: Record<Place, string> = { wallet: 'Wallet', bank: 'Bank', savings: 'Savings' }

/** The move the other way between the same two accounts. */
const REVERSE: Record<Transfer, Transfer> = { withdraw: 'deposit', deposit: 'withdraw', save: 'unsave', unsave: 'save' }

function TransferForm({ balances }: { balances: Balances }) {
  const [params] = useSearchParams()
  const asked = params.get('kind')
  const [kind, setKind] = useState<Transfer>(asked && asked in TRANSFERS ? (asked as Transfer) : 'withdraw')
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ kind: Transfer; amount: number } | null>(null)
  const { busy, run } = useBankCall()
  const { from, to } = TRANSFERS[kind]
  const amount = typed ? Number(typed) : 0

  function choose(next: Transfer) {
    setKind(next)
    setError('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!amount) return setError('Enter how many BPT to move.')
    if (amount > balances[from]) return setError(`Your ${from} holds ${formatBpt(balances[from])}.`)
    const failed = await run(() => bpt.transfer(kind, amount))
    setError(failed)
    if (failed) return
    setDone({ kind, amount })
    setTyped('')
  }

  if (done) {
    const moved = TRANSFERS[done.kind]
    return (
      <div className={styles.receipt} role="status">
        <span className={styles.receiptMark}>
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M5 12.5 10 17.5 19 7" {...stroke} strokeWidth={2.2} />
          </svg>
        </span>
        <p className={styles.receiptAmount}>{formatBpt(done.amount)}</p>
        <p className={styles.note}>
          Moved from your {moved.from} to your {moved.to}.
        </p>
        <dl className={styles.receiptRows}>
          <div>
            <dt>{NAMES[moved.from]} now</dt>
            <dd>{formatBpt(balances[moved.from])}</dd>
          </div>
          <div>
            <dt>{NAMES[moved.to]} now</dt>
            <dd>{formatBpt(balances[moved.to])}</dd>
          </div>
        </dl>
        <div className={styles.receiptActions}>
          <Button type="button" variant="secondary" block onClick={() => setDone(null)}>
            Make another
          </Button>
          <Link to="/bank" className={styles.receiptDone}>
            Done
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form className={styles.transfer} onSubmit={submit} noValidate>
      <div className={styles.kinds} role="group" aria-label="What to do">
        {(Object.keys(TRANSFERS) as Transfer[]).map((k) => (
          <button key={k} type="button" className={styles.kind} aria-pressed={k === kind} onClick={() => choose(k)}>
            {TRANSFERS[k].label}
          </button>
        ))}
      </div>

      <div className={styles.legs}>
        <div className={styles.leg}>
          <span className={styles.legSide}>From</span>
          <span className={styles.legName}>{NAMES[from]}</span>
          <span className={styles.legAmount}>{formatBpt(balances[from])}</span>
        </div>
        <button
          type="button"
          className={styles.swap}
          aria-label={`Switch to ${TRANSFERS[REVERSE[kind]].label}`}
          onClick={() => choose(REVERSE[kind])}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M8 4v15M4.5 15.5 8 19l3.5-3.5M16 20V5M12.5 8.5 16 5l3.5 3.5" {...stroke} />
          </svg>
        </button>
        <div className={styles.leg}>
          <span className={styles.legSide}>To</span>
          <span className={styles.legName}>{NAMES[to]}</span>
          <span className={styles.legAmount}>{formatBpt(balances[to])}</span>
        </div>
      </div>

      <AmountEntry
        value={typed}
        onChange={(digits) => {
          setTyped(digits)
          setError('')
        }}
        error={error}
        quick={quickAmounts(QUICK, balances[from])}
        most={balances[from]}
      />

      {to === 'savings' && (
        <p className={styles.note}>Savings earn {balances.interest_percent}% a day, paid in whole BPT at the end of each full day.</p>
      )}

      <Button type="submit" block loading={busy}>
        {TRANSFERS[kind].label}
        {amount ? ` ${formatBpt(amount)}` : ''}
      </Button>
    </form>
  )
}

function Unlock() {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const { busy, run } = useBankCall()

  async function unlock(full: string) {
    setError(await run(() => bpt.unlock(full)))
    setPin('')
  }

  return (
    <div className={styles.unlock}>
      <span className={styles.shieldIcon} data-on>
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M6 10.5h12V20H6zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" {...stroke} />
        </svg>
      </span>
      <p className={styles.note}>Your bank is locked. Enter your PIN to move BPT and change your security.</p>
      <PinBoxes
        label="PIN"
        value={pin}
        onChange={(v) => {
          setPin(v)
          setError('')
        }}
        onFull={(v) => void unlock(v)}
        error={error || undefined}
      />
      {busy && <p className={styles.note}>Checking your PIN.</p>}
    </div>
  )
}
