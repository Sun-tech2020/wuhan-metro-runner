import * as THREE from 'three'
import { GLTFLoader, type GLTF as ModelGltf } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CHASER_MODEL_URL, RUNNER_MODEL_URL } from './character.ts'
import { ARCH_URL, PORTAL_URL, TOWER_URL } from './landmark.ts'

export const MODEL_URLS = {
  runner: RUNNER_MODEL_URL,
  chaser: CHASER_MODEL_URL,
  tower: TOWER_URL,
  arch: ARCH_URL,
  portal: PORTAL_URL,
}
export type ModelKey = keyof typeof MODEL_URLS
/** Loading that takes longer than this stops blocking the Start buttons. */
export const PRELOAD_TIMEOUT_MS = 20000

export interface PreloadState {
  /** 0–1, byte-weighted across the hero models. */
  progress: number
  /** True once every model has loaded or failed, or the timeout has passed. */
  settled: boolean
  failed: ModelKey[]
  timedOut: boolean
}

interface Slot {
  loaded: number
  total: number
  done: boolean
}

/**
 * Downloads the hero GLBs as soon as the page opens, reporting byte progress.
 * Parsed models are reported as they finish. `null` means a model failed or the wait
 * timed out, so the game should keep that model's procedural fallback.
 */
export class ModelPreload {
  readonly state: PreloadState = { progress: 0, settled: false, failed: [], timedOut: false }
  private readonly result: Partial<Record<ModelKey, ModelGltf | null>> = {}
  private readonly slots = {} as Record<ModelKey, Slot>
  private readonly loader = new GLTFLoader()
  private readonly clock: number
  private readonly tick = window.setInterval(() => this.checkTimeout(), 200)

  private readonly onChange: (state: PreloadState, models: Partial<Record<ModelKey, ModelGltf | null>>) => void

  constructor(onChange: (state: PreloadState, models: Partial<Record<ModelKey, ModelGltf | null>>) => void) {
    this.onChange = onChange
    this.clock = performance.now()
    for (const key of Object.keys(MODEL_URLS) as ModelKey[]) void this.fetchOne(key)
    this.publish()
  }

  private async fetchOne(key: ModelKey): Promise<void> {
    const slot: Slot = { loaded: 0, total: 0, done: false }
    this.slots[key] = slot
    try {
      const res = await fetch(MODEL_URLS[key])
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${MODEL_URLS[key]}`)
      const data = await this.readBytes(res, slot)
      const gltf = await this.loader.parseAsync(data, THREE.LoaderUtils.extractUrlBase(MODEL_URLS[key]))
      slot.loaded = slot.total = data.byteLength
      this.result[key] = gltf
    } catch (err) {
      this.state.failed.push(key)
      if (!(key in this.result)) this.result[key] = null
      console.warn(`3D model ${key} unavailable, using fallback model.`, err)
    }
    slot.done = true
    this.checkTimeout()
    this.publish()
  }

  /** Reads the body in chunks so the bar moves while a model downloads. */
  private async readBytes(res: Response, slot: Slot): Promise<ArrayBuffer> {
    slot.total = Number(res.headers.get('content-length')) || 0
    const reader = res.body?.getReader()
    if (!reader) {
      const data = await res.arrayBuffer()
      slot.loaded = data.byteLength
      return data
    }
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.byteLength
      slot.loaded = size
      this.publish()
    }
    const out = new Uint8Array(size)
    let at = 0
    for (const c of chunks) {
      out.set(c, at)
      at += c.byteLength
    }
    slot.total = size
    return out.buffer
  }

  private checkTimeout(): void {
    if (this.allDone() || this.state.timedOut) return
    if (performance.now() - this.clock < PRELOAD_TIMEOUT_MS) return
    this.state.timedOut = true
    for (const key of Object.keys(this.slots) as ModelKey[]) {
      const slot = this.slots[key]!
      if (slot.done || key in this.result) continue
      this.result[key] = null
    }
    this.publish()
  }

  private allDone(): boolean {
    const slots = Object.values(this.slots)
    return slots.length === Object.keys(MODEL_URLS).length && slots.every((s) => s.done)
  }

  private publish(): void {
    let loaded = 0
    let total = 0
    for (const s of Object.values(this.slots)) {
      // Unknown sizes count as one unit so the bar still advances as files finish.
      const weight = s.total || 1
      total += weight
      loaded += s.done ? weight : Math.min(s.loaded, weight * 0.95)
    }
    this.state.progress = this.allDone() ? 1 : Math.min(0.99, total ? loaded / total : 0)
    if (this.allDone()) window.clearInterval(this.tick)
    // Start unlocks when every model settles, any model fails, or the wait runs out.
    this.state.settled = this.allDone() || this.state.timedOut || this.state.failed.length > 0
    this.onChange(this.state, this.result)
  }
}
