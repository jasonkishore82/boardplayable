import type { BattleEvent } from './battle'

// Dogfight sounds made in the browser, no audio files: the cannon's rattle, the rush of a missile, explosions, hits,
// and the two notes of a lock. Create it from a click or key press, or the browser keeps it silent.

export type DogfightAudio = { play: (e: BattleEvent) => void; setMuted: (muted: boolean) => void; dispose: () => void }

export function createAudio(): DogfightAudio | null {
  if (typeof AudioContext === 'undefined') return null
  const ctx = new AudioContext()
  const out = ctx.createGain()
  out.gain.value = 0.5
  out.connect(ctx.destination)
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

  /** A burst of filtered noise, sweeping from one frequency to another. */
  const noise = (from: number, to: number, seconds: number, gain: number, type: BiquadFilterType = 'lowpass') => {
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + seconds)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    src.connect(f).connect(g).connect(out)
    src.start(t, Math.random() * 0.3, seconds + 0.02)
  }
  const tone = (from: number, to: number, seconds: number, gain: number, delay = 0, type: OscillatorType = 'sine') => {
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + seconds)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + seconds + 0.02)
  }

  const sounds: Record<BattleEvent, () => void> = {
    gun: () => noise(2600, 500, 0.07, 0.22),
    missile: () => noise(600, 2400, 0.8, 0.35, 'bandpass'),
    empty: () => tone(180, 140, 0.12, 0.2, 0, 'square'),
    boom: () => {
      noise(1400, 60, 1.1, 0.8)
      tone(110, 35, 0.6, 0.5)
    },
    hit: () => noise(3800, 1800, 0.05, 0.25, 'bandpass'),
    hurt: () => {
      noise(900, 200, 0.18, 0.5)
      tone(160, 80, 0.15, 0.3, 0, 'triangle')
    },
    lock: () => {
      tone(1050, 1050, 0.07, 0.12)
      tone(1400, 1400, 0.1, 0.12, 0.09)
    },
    wave: () => {
      tone(330, 330, 0.16, 0.16, 0, 'triangle')
      tone(440, 440, 0.26, 0.16, 0.17, 'triangle')
    },
    clear: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.15, i * 0.12, 'triangle')),
    over: () => {
      noise(1000, 40, 1.4, 1)
      tone(220, 55, 1.2, 0.35, 0.1, 'triangle')
    },
  }
  return {
    play(e) {
      // Started from a phone, the browser may hold the sound back until someone clicks here. Skip it meanwhile: queued
      // up, it would all come out at once.
      if (ctx.state === 'suspended') void ctx.resume()
      else sounds[e]()
    },
    setMuted(muted) {
      out.gain.value = muted ? 0 : 0.5
    },
    dispose() {
      void ctx.close()
    },
  }
}
