import { BrandMark } from './BrandMark'
import styles from './Wordmark.module.css'

export function Mark({ size = 24 }: { size?: number }) {
  return <BrandMark size={size} className={styles.mark} />
}

export function Wordmark() {
  return (
    <span className={styles.wordmark}>
      <BrandMark size={32} className={styles.mark} />
      <span className={styles.name}>BoardPlayable</span>
    </span>
  )
}
