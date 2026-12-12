import styles from './Chess.module.css'

// The Cburnett set. LICENSE.md in the same folder must ship with the files.
const FOLDER = '/assets/chess/pieces/cburnett'

/** A chess piece, from its letter: capitals are white. It fills its box; whoever draws it gives it a label. */
export function Piece({ piece, className }: { piece: string; className?: string }) {
  const color = piece === piece.toUpperCase() ? 'w' : 'b'
  return (
    <img
      src={`${FOLDER}/${color}${piece.toUpperCase()}.svg`}
      className={[styles.piece, className].filter(Boolean).join(' ')}
      alt=""
      draggable={false}
      decoding="sync" // a moved piece is a new image: without this it can be missing for a frame
      data-piece=""
    />
  )
}
