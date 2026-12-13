import { NavLink } from 'react-router-dom'
import { useWallet } from '../features/bank/WalletProvider'
import { formatBpt } from '../lib/bpt'
import styles from './AppShell.module.css'

/** The wallet's BPT, always in view. Opens the Bank page. A page can give it its own look with `className`. */
export function WalletLink({ className = styles.wallet }: { className?: string }) {
  const { balances } = useWallet()
  if (!balances) return null
  const label = `Wallet: ${formatBpt(balances.wallet)}`
  return (
    <NavLink to="/bank" className={className} aria-label={label} title={label}>
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7.5h14.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V7.5Z" />
          <path d="M4 7.5 15.5 4.5V7.5" />
          <path d="M20 12h-3.5a1.5 1.5 0 0 0 0 3H20" />
        </g>
      </svg>
      <span>{formatBpt(balances.wallet)}</span>
    </NavLink>
  )
}
