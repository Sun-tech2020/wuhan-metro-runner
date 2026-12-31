import { STORAGE_MUTE } from './constants.ts'

export class GameAudio {
  private ctx: AudioContext | null = null
  muted = localStorage.getItem(STORAGE_MUTE) === '1'
  private stepAt = 0

  setMuted(muted: boolean): void {
    this.muted = muted
    localStorage.setItem(STORAGE_MUTE, muted ? '1' : '0')
  }

  unlock(): void {
    if (!this.ctx) this.ctx = new AudioContext()
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  step(now: number): void {
    if (now - this.stepAt < 0.22) return
    this.stepAt = now
    this.blip(90, 0.04, 'square', 0.04)
  }

  coin(): void {
    this.blip(880, 0.08, 'triangle', 0.08)
    this.blip(1320, 0.1, 'sine', 0.05, 0.05)
  }

  jump(): void {
    this.blip(240, 0.12, 'sine', 0.07)
  }

  slide(): void {
    this.noise(0.12, 0.06)
  }

  power(): void {
    this.blip(520, 0.1, 'square', 0.06)
    this.blip(780, 0.14, 'triangle', 0.05, 0.08)
  }

  horn(): void {
    this.blip(196, 0.28, 'sawtooth', 0.07)
    this.blip(247, 0.32, 'sawtooth', 0.05, 0.05)
  }

  cheer(): void {
    this.blip(523, 0.12, 'triangle', 0.07)
    this.blip(659, 0.12, 'triangle', 0.07, 0.1)
    this.blip(784, 0.18, 'triangle', 0.08, 0.2)
  }

  crash(): void {
    this.noise(0.25, 0.12)
    this.blip(80, 0.3, 'sawtooth', 0.08)
  }

  private blip(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0): void {
    if (this.muted) return
    this.unlock()
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  private noise(dur: number, gain: number): void {
    if (this.muted) return
    this.unlock()
    const ctx = this.ctx
    if (!ctx) return
    const n = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate)
    const data = n.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = n
    const g = ctx.createGain()
    const t = ctx.currentTime
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(g)
    g.connect(ctx.destination)
    src.start(t)
  }
}
