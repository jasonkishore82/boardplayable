import { useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Button } from '../components/Button'
import styles from './SignOutButton.module.css'

/** Sign-out icon for the bottom of the sidebar. It asks first, in a small dialog, so a stray click can't sign anyone out. */
export function SignOutButton() {
  const { user, signOut } = useAuth()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)

  const close = () => dialog.current?.close()

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => dialog.current?.showModal()}
        aria-label="Sign out"
        title="Sign out"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
          <path d="M10 16l-4-4 4-4" />
          <path d="M6 12h10" />
        </svg>
      </button>

      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="sign-out-title"
        // A click on the dimmed area around the card closes it.
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) close()
        }}
        onCancel={(event) => {
          if (busy) event.preventDefault()
        }}
      >
        <div className={styles.card}>
          <h2 id="sign-out-title" className={styles.title}>
            Sign out?
          </h2>
          <p className={styles.body}>
            {user?.isGuest
              ? 'You’re playing as a guest. Once you sign out, you can’t get back to this profile.'
              : 'You can sign back in any time with your email and password.'}
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={close} disabled={busy} autoFocus>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await signOut()
                } finally {
                  setBusy(false)
                  close()
                }
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </dialog>
    </>
  )
}
