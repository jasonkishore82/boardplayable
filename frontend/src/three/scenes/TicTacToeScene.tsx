import type { ThreeEvent } from '@react-three/fiber'
import { useState } from 'react'
import { canPlay, lastCell, type TttState } from '../../games/engines/tic-tac-toe/rules'
import { GameCanvas } from '../GameCanvas'
import { CameraRig, Floor, SceneLights, type SceneProps } from './shared'

const SPACING = 1.5

// The flat board's colours (chess/tokens.css and TicTacToe.module.css).
const LINE = '#8a98a5'
const SQUARE = '#dfe3e6'
const LIT = '#dac6a1'
const HOVER = '#c9d0d6'
const INK = { X: '#1b1a17', O: '#7d5714' }

/** Tile 0 to 8 to a place on the board: three columns along x, three rows along z. */
const cellXZ = (cell: number): [number, number] => [((cell % 3) - 1) * SPACING, (Math.floor(cell / 3) - 1) * SPACING]

/** A tic-tac-toe board in 3D. In 3D view you can play on it; in cinematic view it is for watching. */
export default function TicTacToeScene({ game: raw, myId, send, mode }: SceneProps) {
  const game = raw as TttState
  const cinematic = mode === 'cinematic'
  const [hover, setHover] = useState<number | null>(null)

  const last = lastCell(game)
  const focus: [number, number, number] = last !== null ? [cellXZ(last)[0], 0, cellXZ(last)[1]] : [0, 0, 0]

  return (
    <GameCanvas camera={{ position: [0, 6, 7], fov: 38 }}>
      <fog attach="fog" args={['#ffffff', 14, 28]} />
      <SceneLights mode={mode} />
      <Floor radius={16} />
      <CameraRig mode={mode} focus={focus} distance={6.6} />

      {/* The slab the game is played on. */}
      <mesh position={[0, -0.14, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.1, 0.28, 5.1]} />
        <meshStandardMaterial color={LINE} roughness={0.8} />
      </mesh>

      {game.board.map((value, cell) => {
        const [x, z] = cellXZ(cell)
        const playable = !cinematic && canPlay(game, myId, cell)
        // The winning three, or the last square played while the round is on.
        const lit = game.line ? game.line.includes(cell) : !game.winner && cell === last
        return (
          <group key={cell} position={[x, 0, z]}>
            <mesh
              position={[0, 0.0, 0]}
              receiveShadow
              onClick={(event: ThreeEvent<MouseEvent>) => {
                if (event.delta > 6 || !playable) return // a drag to turn the board, or not your move
                event.stopPropagation()
                send({ type: 'move', cell })
              }}
              onPointerOver={(event: ThreeEvent<PointerEvent>) => {
                setHover(cell)
                const canvas = event.nativeEvent.target as HTMLElement | null
                if (canvas) canvas.style.cursor = playable ? 'pointer' : cinematic ? 'default' : 'grab'
              }}
              onPointerOut={() => setHover((current) => (current === cell ? null : current))}
            >
              <boxGeometry args={[1.38, 0.18, 1.38]} />
              <meshStandardMaterial color={lit ? LIT : playable && hover === cell ? HOVER : SQUARE} roughness={0.8} />
            </mesh>
            {value && <Mark mark={value} />}
          </group>
        )
      })}
    </GameCanvas>
  )
}

/** An X or an O lying on its square. */
function Mark({ mark }: { mark: 'X' | 'O' }) {
  const material = <meshStandardMaterial color={INK[mark]} roughness={0.6} />
  return (
    <group position={[0, 0.2, 0]}>
      {mark === 'X' ? (
        <>
          <mesh rotation-y={Math.PI / 4} castShadow>
            <boxGeometry args={[1.0, 0.22, 0.22]} />
            {material}
          </mesh>
          <mesh rotation-y={-Math.PI / 4} castShadow>
            <boxGeometry args={[1.0, 0.22, 0.22]} />
            {material}
          </mesh>
        </>
      ) : (
        <mesh rotation-x={Math.PI / 2} castShadow>
          <torusGeometry args={[0.36, 0.115, 20, 48]} />
          {material}
        </mesh>
      )}
    </group>
  )
}
