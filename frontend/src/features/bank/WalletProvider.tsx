import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { bpt, type Balances } from '../../lib/bpt'

type WalletState = {
  /** Null until the first read. */
  balances: Balances | null
  /** The last read did not reach the bank. */
  failed: boolean
  /** Use the balances an API call answered with, so every screen shows the same numbers. */
  show: (balances: Balances) => void
  reload: () => Promise<void>
}

const WalletContext = createContext<WalletState | null>(null)

/** The player's BPT for the whole app: the top bar's wallet and the Bank page read the same numbers. They are read
 *  again when the window comes back into view, since a game in another tab may have changed the wallet. */
export function WalletProvider({ children }: { children: ReactNode }) {
  const [balances, setBalances] = useState<Balances | null>(null)
  const [failed, setFailed] = useState(false)

  const reload = useCallback(async () => {
    try {
      setBalances(await bpt.balances())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void reload()
    const onShow = () => {
      if (!document.hidden) void reload()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [reload])

  return <WalletContext.Provider value={{ balances, failed, show: setBalances, reload }}>{children}</WalletContext.Provider>
}

export function useWallet(): WalletState {
  const state = useContext(WalletContext)
  if (!state) throw new Error('useWallet needs a WalletProvider above it')
  return state
}
