import { useId } from 'react'
import styles from './BankPage.module.css'

export type Quick = { label: string; amount: number }

/** A large amount in the middle of the screen, as banking apps take one, with quick amounts under it. `value` is
 *  the digits typed; a quick amount over `most` is greyed out. */
export function AmountEntry({
  value,
  onChange,
  error,
  quick,
  most,
}: {
  value: string
  onChange: (digits: string) => void
  error: string
  quick: Quick[]
  most: number
}) {
  const id = useId()
  const amount = value ? Number(value) : 0

  return (
    <>
      <div className={styles.amount}>
        <label htmlFor={id} className={styles.amountLabel}>
          Amount
        </label>
        <div className={styles.amountRow}>
          <input
            id={id}
            className={styles.amountInput}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            // the width in browsers without field-sizing: content
            size={Math.max(1, amount.toLocaleString('en-US').length)}
            value={value ? amount.toLocaleString('en-US') : ''}
            // 12 digits keeps the number exact as a JavaScript number and well past any balance
            onChange={(e) => onChange(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12))}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          <span className={styles.amountUnit}>BPT</span>
        </div>
        {error && (
          <p id={`${id}-error`} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>

      <div className={styles.quick}>
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            className={styles.chip}
            disabled={q.amount < 1 || q.amount > most}
            onClick={() => onChange(String(q.amount))}
          >
            {q.label}
          </button>
        ))}
      </div>
    </>
  )
}

/** Quick amounts: the round ones, then "All" for `all`. */
export function quickAmounts(round: number[], all: number): Quick[] {
  return [...round.map((n) => ({ label: n.toLocaleString('en-US'), amount: n })), { label: 'All', amount: all }]
}
