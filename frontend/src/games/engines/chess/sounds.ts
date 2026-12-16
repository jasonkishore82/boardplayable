// Short sounds made in the browser, so there are no files to load: a knock for a move, a double knock for a capture, two
// notes for check, and three ticks when your own clock is nearly out.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChessState, Color } from './rules'

export type Sound = 'move' | 'capture' | 'check' | 'low'

/** Under this much time a clock turns red and ticks once. */
export const LOW_TIME = 20000

const KEY = 'boardplayable.chess.sound'

function readOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

let audio: AudioContext | null = null

// Browsers only allow sound once the page has been touched.
function unlock() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    // No sound on this device.
  }
}

function tone(out: AudioContext, at: number, from: number, to: number, length: number, volume: number, type: OscillatorType) {
  const source = out.createOscillator()
  const gain = out.createGain()
  source.type = type
  source.frequency.setValueAtTime(from, at)
  source.frequency.exponentialRampToValueAtTime(to, at + length)
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(gain).connect(out.destination)
  source.start(at)
  source.stop(at + length)
}

/** Wood on wood: a low thud with a click on top. */
function knock(out: AudioContext, at: number, pitch: number, volume: number) {
  tone(out, at, pitch, pitch * 0.55, 0.09, volume, 'sine')
  tone(out, at, pitch * 6, pitch * 2, 0.018, volume * 0.35, 'triangle')
}

function play(sound: Sound) {
  if (!audio || audio.state !== 'running') return
  const at = audio.currentTime
  if (sound === 'low') {
    for (const i of [0, 1, 2]) tone(audio, at + i * 0.16, 990, 980, 0.06, 0.16, 'sine')
    return
  }
  knock(audio, at, 210, 0.5)
  if (sound === 'capture') knock(audio, at + 0.055, 290, 0.45)
  if (sound === 'check') {
    tone(audio, at + 0.06, 620, 620, 0.13, 0.14, 'sine')
    tone(audio, at + 0.17, 830, 830, 0.18, 0.14, 'sine')
  }
}

/** What to play for a move, from its notation: "Qxf7+" is a check, "exd5" a capture. */
export const soundOf = (san: string): Sound => (/[+#]$/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move')

/** Whether sounds are on, and the switch for it. The choice is kept on this device. */
export function useSoundSetting(): [boolean, () => void] {
  const [on, setOn] = useState(readOn)
  const toggle = useCallback(() => {
    setOn((was) => {
      try {
        localStorage.setItem(KEY, was ? 'off' : 'on')
      } catch {
        // It still changes for this visit.
      }
      return !was
    })
  }, [])
  return [on, toggle]
}

/** Plays the sounds of a live game. Moves already played when the page opens stay silent. `onLowTime` is called with the
 *  ticks, whether or not sound is on. */
export function useGameSounds(game: ChessState, mine: Color | null, on: boolean, onLowTime: () => void) {
  const enabled = useRef(on)
  enabled.current = on
  const lowTime = useRef(onLowTime)
  lowTime.current = onLowTime

  useEffect(() => {
    unlock() // works straight away when the player got here by pressing Play
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  const moves = game.history ?? []
  const heard = useRef({ round: game.round, count: moves.length })
  const latest = moves.at(-1)
  useEffect(() => {
    const before = heard.current
    heard.current = { round: game.round, count: moves.length }
    const isNew = before.round === game.round ? moves.length > before.count : moves.length > 0
    if (isNew && latest && enabled.current) play(soundOf(latest))
  }, [game.round, moves.length, latest])

  // Once, as the player's own clock passes the mark.
  const clock = game.clock
  useEffect(() => {
    if (!mine || !clock || clock.running !== mine || clock[mine] <= LOW_TIME) return
    const id = window.setTimeout(() => {
      if (enabled.current) play('low')
      lowTime.current()
    }, clock[mine] - LOW_TIME)
    return () => window.clearTimeout(id)
  }, [clock, mine])
}
