import type { ReactNode } from 'react'
import type { PhoneController } from './usePhoneController'
import styles from './PhonePanel.module.css'

// The "use your phone as the controller" card on a game's menu (Free Flight, Cricket nets, Bowling, Badminton, Race Car X): the QR code to scan, the address, the room
// code, and whether a phone is linked. Shows nothing when the relay isn't running (see usePhoneController).
export function PhonePanel({
  ctrl,
  gameName,
  linked = (
    <>
      Phone linked. Tilt to fly, then press <b>Start</b> on your phone.
    </>
  ),
  compact = false,
}: {
  ctrl: PhoneController
  gameName: string
  /** What the card says once the phone is sending motion. */
  linked?: ReactNode
  /** The code with the text beside it, for a menu without much height to spare. */
  compact?: boolean
}) {
  if (!ctrl.available || !ctrl.qrSrc) return null

  if (ctrl.ready) {
    return (
      <div className={[styles.card, styles.linked].join(' ')} role="status">
        <i className={[styles.dot, styles.ok].join(' ')} />
        <span>{linked}</span>
      </div>
    )
  }

  if (compact) {
    return (
      <div className={[styles.card, styles.compact].join(' ')}>
        <img className={styles.qr} src={ctrl.qrSrc} alt={`QR code to open the ${gameName} phone controller`} width={124} height={124} />
        <div>
          <div className={styles.title}>Fly with your phone</div>
          {ctrl.phones > 0 ? (
            <p className={styles.warn}>
              Phone connected. Now tap <b>Turn on motion</b> on it.
            </p>
          ) : (
            <p>Scan this on the same Wi-Fi. If the phone warns about the certificate, open the details and continue.</p>
          )}
          <p>
            Game code <b>{ctrl.code}</b>
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.card}>
      <div className={styles.title}>Use your phone as the controller</div>
      <img className={styles.qr} src={ctrl.qrSrc} alt={`QR code to open the ${gameName} phone controller`} width={132} height={132} />
      <div className={styles.code}>
        Game code <b>{ctrl.code}</b>
      </div>
      {ctrl.phoneUrl && <div className={styles.url}>{ctrl.phoneUrl}</div>}
      {ctrl.phones > 0 ? (
        <div className={[styles.hint, styles.warn].join(' ')}>
          <i className={[styles.dot, styles.amber].join(' ')} />A phone is connected but no motion yet. On the phone,
          tap <b>Enable motion</b>.
        </div>
      ) : (
        <div className={styles.hint}>Same Wi-Fi · scan with the camera · accept the certificate warning</div>
      )}
    </div>
  )
}
