import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Button } from '../../components/Button'
import { TextField } from '../../components/TextField'
import { authBackend } from '../../lib/auth'
import { clearDeviceData, downloadMyData } from '../../lib/dataRights'
import { BackdropPicker } from './BackdropPicker'
import styles from './ProfilePage.module.css'

const CONFIRM_WORD = 'delete'

/** /settings: the account, the background picture, and deleting the account. */
export function ProfilePage() {
  const { user, username, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [exporting, setExporting] = useState(false)

  function cancelDelete() {
    setConfirming(false)
    setTyped('')
    setDeleteError('')
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault()
    if (!authBackend || typed.trim().toLowerCase() !== CONFIRM_WORD) return
    setDeleting(true)
    setDeleteError('')
    try {
      await authBackend.deleteAccount()
    } catch {
      setDeleting(false)
      setDeleteError('We couldn’t delete your account. Try again in a moment.')
      return
    }
    // The user no longer exists. Clear what this device kept for them, then the local session; the router returns to
    // sign-in.
    if (user) clearDeviceData(user.id)
    await signOut()
  }

  const name = username ?? user?.email?.split('@')[0] ?? 'Player'

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Settings</h1>

      <div className={styles.panel}>
        <Row title="Account">
          <div className={styles.account}>
            <div className={styles.who}>
              <p className={styles.name}>{name}</p>
              <p className={styles.note}>
                {user?.isGuest ? 'Guest. You can’t get back to this profile after you sign out.' : user?.email}
              </p>
              <p className={styles.note}>
                You can change your picture on your <Link to="/profile">profile</Link>.
              </p>
            </div>
            <Button
              variant="secondary"
              loading={signingOut}
              onClick={async () => {
                setSigningOut(true)
                await signOut()
              }}
            >
              Sign out
            </Button>
          </div>
        </Row>

        <Row title="Background">
          <BackdropPicker />
        </Row>

        <Row title="Your data">
          <p className={styles.note}>
            Download a copy of your account, progress, friends and messages. See our{' '}
            <Link to="/privacy">Privacy Policy</Link> and <Link to="/terms">Terms</Link>.
          </p>
          <Button
            variant="secondary"
            loading={exporting}
            disabled={!user}
            onClick={async () => {
              if (!user) return
              setExporting(true)
              try {
                await downloadMyData(user)
              } finally {
                setExporting(false)
              }
            }}
          >
            Download my data
          </Button>
        </Row>

        <Row title="Delete account">
          <p className={styles.note}>
            This removes your email, profile, progress, friends, invites, messages, chess rating and BPT, and the
            pictures kept on this device. It can’t be undone.
          </p>
          {!confirming ? (
            <Button variant="secondary" className={styles.delete} onClick={() => setConfirming(true)}>
              Delete account
            </Button>
          ) : (
            <form className={styles.confirm} onSubmit={deleteAccount} noValidate>
              <TextField
                id="delete-confirm"
                label={`Type “${CONFIRM_WORD}” to confirm`}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                error={deleteError || undefined}
              />
              <div className={styles.actions}>
                <Button
                  type="submit"
                  variant="danger"
                  loading={deleting}
                  disabled={typed.trim().toLowerCase() !== CONFIRM_WORD}
                >
                  Delete account
                </Button>
                <Button type="button" variant="secondary" onClick={cancelDelete} disabled={deleting}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Row>
      </div>
    </div>
  )
}

/** One setting: its name on the left, its controls on the right. */
function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.row} aria-label={title}>
      <h2 className={styles.rowTitle}>{title}</h2>
      <div className={styles.rowBody}>{children}</div>
    </section>
  )
}
