import { Button } from '../../components/Button'
import styles from './Room.module.css'

type Props = {
  code: string
  codeCopied: boolean
  linkCopied: boolean
  onCopyCode: () => void
  onCopyLink: () => void
}

/** Beside the board while a friend's seat is empty: the link to send them, and the code to read out. */
export function InvitePanel({ code, codeCopied, linkCopied, onCopyCode, onCopyLink }: Props) {
  return (
    <div className={styles.invitePanel} data-export-skip="">
      <h2 className={styles.panelTitle}>Invite a friend</h2>
      <p className={styles.muted}>The game starts when they join.</p>
      <Button block onClick={onCopyLink}>
        <span aria-live="polite">{linkCopied ? 'Link copied' : 'Copy invite link'}</span>
      </Button>
      <button
        type="button"
        className={styles.code}
        onClick={onCopyCode}
        aria-label={`Room code ${code.split('').join(' ')}. Press to copy.`}
        title="Copy room code"
      >
        <span className={styles.codeLabel} aria-live="polite">
          {codeCopied ? 'Copied' : 'Room code'}
        </span>
        <span className={styles.codeValue}>{code}</span>
      </button>
    </div>
  )
}
