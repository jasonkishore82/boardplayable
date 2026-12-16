// The BoardPlayable mark: a white B on a red tile. Its two holes are a round game piece and a square of a board, so it
// stands for the whole library and not for one game. Flat colours, drawn in a 64-unit square.
// public/favicon.svg and public/logo-bp.svg are copies of this drawing, so change all three together.

type Props = {
  size?: number
  title?: string
  className?: string
}

export function BrandMark({ size = 48, title, className }: Props) {
  const a11y = title ? ({ role: 'img', 'aria-label': title } as const) : ({ 'aria-hidden': true } as const)

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} {...a11y}>
      <rect width="64" height="64" rx="10" fill="#e3123f" />
      <path
        d="M15 11H35.5A11.5 11.5 0 0 1 44.5 29.7A12.5 12.5 0 0 1 38 53H15ZM26 22.5A5 5 0 1 0 36 22.5A5 5 0 1 0 26 22.5ZM26 36V45H36V36Z"
        fill="#fff"
        fillRule="evenodd"
      />
    </svg>
  )
}
