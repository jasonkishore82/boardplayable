import { useState } from 'react'
import { ApiError } from '../../lib/api'
import type { Balances } from '../../lib/bpt'
import { useWallet } from './WalletProvider'

/** Runs a bank call. Answers go to every screen through the wallet; a 423 means the PIN timed out, so the balances
 *  are read again and the page asks for it. `run` returns the error message, or '' when it worked. */
export function useBankCall() {
  const { show, reload } = useWallet()
  const [busy, setBusy] = useState(false)
  const run = async (call: () => Promise<Balances>): Promise<string> => {
    setBusy(true)
    try {
      show(await call())
      return ''
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) void reload()
      return err instanceof ApiError ? err.message : 'Couldn’t reach the bank. Try again in a moment.'
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}
