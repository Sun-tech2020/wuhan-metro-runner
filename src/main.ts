import './style.css'
import { Game, type GameState, type Hud } from './game/game.ts'
import { ModelPreload, type ModelKey, type PreloadState } from './game/preload.ts'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const menu = document.querySelector<HTMLDivElement>('#menu')!
const preloadBox = document.querySelector<HTMLDivElement>('#preload')!
const preloadText = document.querySelector<HTMLSpanElement>('#preload-text')!
const preloadFill = document.querySelector<HTMLElement>('#preload-fill')!
const pause = document.querySelector<HTMLDivElement>('#pause')!
const over = document.querySelector<HTMLDivElement>('#over')!
const hudEl = document.querySelector<HTMLDivElement>('#hud')!
const toastEl = document.querySelector<HTMLDivElement>('#toast')!
const checkinEl = document.querySelector<HTMLDivElement>('#checkin')!
const floatEl = document.querySelector<HTMLDivElement>('#floats')!
const bubbleEl = document.querySelector<HTMLDivElement>('#catch-bubble')!
const turnEl = document.querySelector<HTMLDivElement>('#turn')!
const turnLabel = document.querySelector<HTMLElement>('#turn-label')!
const turnKeys = document.querySelector<HTMLSpanElement>('#turn-keys')!
const turnBar = document.querySelector<HTMLElement>('#turn-bar')!
const reasonEl = document.querySelector<HTMLParagraphElement>('#over-reason')!
const touchUi = matchMedia('(pointer: coarse)').matches
const distEl = document.querySelector<HTMLSpanElement>('#dist')!
const scoreEl = document.querySelector<HTMLSpanElement>('#score')!
const coinEl = document.querySelector<HTMLSpanElement>('#coins')!
const comboEl = document.querySelector<HTMLSpanElement>('#combo')!
const stageEl = document.querySelector<HTMLSpanElement>('#stage')!
const chaseEl = document.querySelector<HTMLDivElement>('#chase')!
const chaseFill = document.querySelector<HTMLDivElement>('#chase-fill')!
const bestMenu = document.querySelector<HTMLSpanElement>('#best-menu')!
const bestOver = document.querySelector<HTMLSpanElement>('#best-over')!
const overScore = document.querySelector<HTMLSpanElement>('#over-score')!
const noodleBar = document.querySelector<HTMLDivElement>('#bar-noodle')!
const doupiBar = document.querySelector<HTMLDivElement>('#bar-doupi')!
const magnetBar = document.querySelector<HTMLDivElement>('#bar-magnet')!
const muteBtn = document.querySelector<HTMLButtonElement>('#mute')!

// Buttons drop focus so a later Space press jumps without clicking them again.
document.addEventListener('click', (e) => {
  if (e.target instanceof HTMLButtonElement) e.target.blur()
})

window.__WMR_ERRORS = []
window.addEventListener('error', (e) => {
  window.__WMR_ERRORS.push(String(e.message))
})
window.addEventListener('unhandledrejection', (e) => {
  window.__WMR_ERRORS.push(String(e.reason))
})

const game = new Game(canvas)
window.__WMR = game

function show(state: GameState): void {
  menu.classList.toggle('hidden', state !== 'menu')
  pause.classList.toggle('hidden', state !== 'paused')
  over.classList.toggle('hidden', state !== 'over')
  hudEl.classList.toggle('hidden', state === 'menu')
  if (state !== 'catching') bubbleEl.classList.add('hidden')
  if (state === 'over') reasonEl.textContent = String(game.snapshot().failReason ?? '')
}

game.onState = show
game.onHud = (hud: Hud) => {
  paint(hud)
  const snap = game.snapshot()
  document.title = `武汉跑酷 ${String(snap.stage)} ${Math.floor(Number(snap.dist))}m ${window.__WMR_ERRORS.length ? 'ERR' : 'OK'}`
}
show('menu')
setStartEnabled(false)
startPreload()
bestMenu.textContent = String(game.best)
muteBtn.textContent = game.audio.muted ? '音效：关' : '音效：开'

document.querySelector('#btn-start')!.addEventListener('click', () => game.start(0, false))
document.querySelector('#btn-bridge')!.addEventListener('click', () => game.start(900, false))
document.querySelector('#btn-resume')!.addEventListener('click', () => game.resume())
document.querySelector('#btn-pause-bridge')!.addEventListener('click', () => game.start(900, false))
document.querySelector('#btn-quit')!.addEventListener('click', () => game.toMenu())
document.querySelector('#btn-retry')!.addEventListener('click', () => game.start(0, false))
document.querySelector('#btn-over-bridge')!.addEventListener('click', () => game.start(900, false))
document.querySelector('#btn-menu')!.addEventListener('click', () => game.toMenu())
document.querySelector('#btn-pause')!.addEventListener('click', () => game.pause())
muteBtn.addEventListener('click', () => {
  game.audio.setMuted(!game.audio.muted)
  muteBtn.textContent = game.audio.muted ? '音效：关' : '音效：开'
})

let shownFloats = ''

function paint(hud: Hud): void {
  distEl.textContent = `${Math.floor(hud.distance)} m`
  scoreEl.textContent = String(hud.score)
  coinEl.textContent = String(hud.coins)
  comboEl.textContent = `x${Math.max(1, hud.combo)}`
  stageEl.textContent = hud.stageLabel
  chaseEl.classList.toggle('hidden', !hud.chasing)
  chaseFill.style.width = `${Math.max(8, Math.min(100, (hud.catchGap / 10) * 100))}%`
  noodleBar.style.width = `${(hud.noodle / 5.2) * 100}%`
  doupiBar.style.width = hud.doupi ? '100%' : '0%'
  magnetBar.style.width = `${(hud.magnet / 8) * 100}%`
  toastEl.textContent = hud.toast
  toastEl.classList.toggle('hidden', !hud.toast)
  checkinEl.textContent = hud.banner
  checkinEl.classList.toggle('hidden', !hud.banner)
  turnEl.classList.toggle('hidden', !hud.turn)
  floatEl.classList.toggle('lowered', Boolean(hud.turn))
  if (hud.turn) {
    const left = hud.turn.dir === 'L'
    turnEl.classList.toggle('right', !left)
    turnEl.classList.toggle('urgent', hud.turn.urgent)
    const label = left ? '向左转！' : '向右转！'
    if (turnLabel.textContent !== label) {
      turnLabel.textContent = label
      turnKeys.textContent = touchUi ? (left ? '向左滑动' : '向右滑动') : left ? '按 A 或 ←' : '按 D 或 →'
    }
    turnBar.style.width = `${(1 - hud.turn.progress) * 100}%`
  }
  const floats = hud.floats.map((t) => `<div class="pop" style="color:${escapeHtml(t.color)}">${escapeHtml(t.text)}</div>`).join('')
  if (floats !== shownFloats) floatEl.innerHTML = shownFloats = floats
  bubbleEl.textContent = hud.catchLine
  bubbleEl.classList.toggle('hidden', !hud.catchLine)
  bestMenu.textContent = String(hud.best)
  bestOver.textContent = String(hud.best)
  overScore.textContent = String(hud.score)
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

const params = new URLSearchParams(location.search)
let autostart = params.get('autostart') === '1'
function startPreload(): void {
  const loaded: Partial<Record<ModelKey, GLTF | null>> = {}
  new ModelPreload((state, models) => {
    Object.assign(loaded, models)
    paintPreload(state, loaded)
  })
}

function paintPreload(state: PreloadState, loaded: Partial<Record<ModelKey, GLTF | null>>): void {
  const pct = Math.round(state.progress * 100)
  preloadFill.style.width = `${pct}%`
  if (!state.settled) {
    preloadText.textContent = `正在加载 3D 模型... ${pct}%`
    return
  }
  // Apply models only once loading has settled, so the cast never swaps mid-screen.
  game.applyModels(loaded.runner, loaded.chaser, loaded.tower, loaded.arch, loaded.portal)
  game.assetsSettled = true
  setStartEnabled(true)
  const ok = !state.timedOut && !state.failed.length
  preloadBox.classList.toggle('done', ok)
  preloadBox.classList.toggle('notice', !ok)
  if (!ok) preloadText.textContent = state.timedOut ? '3D 模型加载较慢，可先开始；模型到达后会自动换上' : '部分 3D 模型未加载，已使用简模'
  if (autostart) {
    autostart = false
    const from = Number(params.get('from') || '0')
    game.start(Number.isFinite(from) ? from : 0, params.get('demo') === '1')
  }
}

function setStartEnabled(on: boolean): void {
  for (const id of ['#btn-start', '#btn-bridge', '#btn-retry', '#btn-over-bridge', '#btn-pause-bridge']) {
    document.querySelector<HTMLButtonElement>(id)!.disabled = !on
  }
}

declare global {
  interface Window {
    __WMR: Game
    __WMR_READY?: boolean
    __WMR_ERRORS: string[]
  }
}
