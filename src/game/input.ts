export type Action = 'left' | 'right' | 'jump' | 'slide' | 'pause'

const SWIPE_PX = 26

const KEYS: Record<string, Action> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  ArrowDown: 'slide',
  KeyS: 'slide',
  KeyP: 'pause',
  Escape: 'pause',
}

export class Input {
  private queue: Action[] = []
  private touchX = 0
  private touchY = 0
  private touching = false
  enabled = true

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => this.onKey(e))
    target.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false })
    target.addEventListener('touchend', (e) => this.onTouch(e), { passive: false })
    // Acting mid-swipe means a turn registers without waiting for the finger to lift.
    target.addEventListener('touchmove', (e) => this.onTouch(e), { passive: false })
    target.addEventListener('touchcancel', () => {
      this.touching = false
    })
  }

  push(action: Action): void {
    this.queue.push(action)
  }

  clear(): void {
    this.queue = []
    this.touching = false
  }

  /** Returns everything pressed since the last frame, so a slow frame never drops input. */
  consume(): Action[] {
    const out = this.queue
    this.queue = []
    return out
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return
    const action = KEYS[e.code] ?? KEYS[e.key] ?? (e.key?.length === 1 ? KEYS[`Key${e.key.toUpperCase()}`] : undefined)
    if (!action) return
    e.preventDefault()
    if (e.repeat) return
    this.push(action)
  }

  private onTouchStart(e: TouchEvent): void {
    if (!this.enabled) return
    const t = e.changedTouches[0]
    if (!t) return
    this.touching = true
    this.touchX = t.clientX
    this.touchY = t.clientY
  }

  private onTouch(e: TouchEvent): void {
    if (e.type === 'touchmove') e.preventDefault()
    const t = e.changedTouches[0]
    const swiping = this.enabled && this.touching && t
    if (e.type === 'touchend') this.touching = false
    if (!swiping) return
    const dx = t.clientX - this.touchX
    const dy = t.clientY - this.touchY
    if (Math.hypot(dx, dy) < SWIPE_PX) return
    this.touching = false
    if (e.cancelable) e.preventDefault()
    if (Math.abs(dx) > Math.abs(dy)) this.push(dx < 0 ? 'left' : 'right')
    else this.push(dy < 0 ? 'jump' : 'slide')
  }
}
