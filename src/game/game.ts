import * as THREE from 'three'
import {
  BRIDGE_START,
  CATCH_CINEMATIC,
  CATCH_EXIT_GAP,
  CATCH_RUSH_RATE,
  CATCH_START,
  CATCH_TIGHT,
  CHASE_ESCAPE_METERS,
  CHASE_ESCAPE_SECONDS,
  COMBO_FLOATS,
  GRAVITY,
  HUMOR_LINES,
  JUMP_VELOCITY,
  LANE_LERP,
  LANE_X,
  MAX_SPEED,
  SLIDE_DURATION,
  SPEED_PER_METER,
  START_SPEED,
  STORAGE_BEST,
  TOAST_END,
  TURN_GRACE,
  TURN_WINDOW_MAX,
  TURN_WINDOW_MIN,
  TURN_WINDOW_SECONDS,
} from './constants.ts'
import { Backdrop, GOLDEN_FOG, Particles, Sky } from './atmosphere.ts'
import { patchCurve, updateCurve } from './curve.ts'
import { NIGHT } from './neon.ts'
import { GameAudio } from './audio.ts'
import { CHASER_MODEL_URL, RunnerCharacter, ring } from './character.ts'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { frameChaser } from './framing.ts'
import { Input, type Action } from './input.ts'
import { loadFoodPack } from './foods.ts'
import { TRAIN_ROOF_TOP, makeAuntie, makeRunner } from './models.ts'
import { landmarkLabel, nightAmount, stageAt, type Corner, type Pose, type TurnDir } from './path.ts'
import { LOW_POWER } from './scenery.ts'
import { World } from './world.ts'

const ROOF_Y = 2.46
const CHASE_SIDE_OFFSET = 2.35
const CHASE_MAX_GAP = 2.2
const CHASE_EDGE = 3.6
const CATCH_LINES = ['跑哪克！', '看你往哪跑！'] as const
/** Screen left for the whole run: moving to the other side would cross or jump past the player. */
const CHASE_SCREEN_SIDE = -1
/** Bounds for the procedural models, in their own unscaled units. */
const FALLBACK_PLAYER_BOX = [0, 0.9, 1.85].flatMap((y) => ring(0, y, 0.15, 0.5, 0.7))
const FALLBACK_CHASER_BOX = [0, 1, 2.05].flatMap((y) => ring(0, y, 0.12, 0.64, 0.56))

export interface TurnCue {
  dir: TurnDir
  /** 0 when the window opens, 1 at the corner. */
  progress: number
  urgent: boolean
}

export type GameState = 'menu' | 'playing' | 'paused' | 'catching' | 'over'

export interface FloatCue {
  text: string
  color: string
}

export interface Hud {
  distance: number
  score: number
  coins: number
  combo: number
  best: number
  catchGap: number
  chasing: boolean
  noodle: number
  doupi: number
  magnet: number
  toast: string
  floats: FloatCue[]
  turn: TurnCue | null
  stageLabel: string
  banner: string
  catchLine: string
}

export class Game {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(64, 1, 0.08, 520)
  readonly audio = new GameAudio()
  readonly input: Input
  state: GameState = 'menu'
  demo = false
  private world: World
  private player: THREE.Group
  private character = new RunnerCharacter()
  private characterStatus: 'loading' | 'ready' | 'fallback' = 'loading'
  private roofLift = 0
  private auntie: THREE.Group
  private chaser = new RunnerCharacter({ url: CHASER_MODEL_URL, phase: 0.5, slides: false, clearance: 0.03 })
  private chaserStatus: 'loading' | 'ready' | 'fallback' = 'loading'
  private chaseShift: number | null = null
  private hemi: THREE.HemisphereLight
  private sun: THREE.DirectionalLight
  private fill: THREE.DirectionalLight
  private sky = new Sky()
  private backdrop = new Backdrop()
  private particles = new Particles()
  private lastFrame = performance.now()
  private dist = 0
  private lane = 1
  private laneX: number = LANE_X[1]
  private y = 0
  private vy = 0
  private sliding = 0
  private speed = START_SPEED
  private score = 0
  private coins = 0
  private combo = 0
  private comboTimer = 0
  private catchGap = CATCH_START
  private lastMistake = -99
  private lastHitDist = -999
  private chasing = false
  private rushT = 0
  private catchT = 0
  private catchLine = ''
  private readonly catchDustAt = new THREE.Vector3()
  private readonly catchPuffs = new THREE.Group()
  private catchPuffLife = 0
  private invuln = 0
  private stumble = 0
  private shield = false
  private noodleT = 0
  private magnetT = 0
  private yaw = 0
  private turnedSeg = -1
  private camYaw = 0
  private turnWait = 0
  /** Until this distance, a repeat of the turn just taken is ignored. */
  private turnSettle = 0
  private turnSettleDir: Action | null = null
  private jumpQueue = 0
  private failReason = ''
  private prevDist = 0
  /** Train whose front the runner has already passed or cleared. */
  private boarded: number | null = null
  private toast = ''
  private toastT = 0
  private floats: { text: string; color: string; t: number }[] = []
  private landmarkShown = ''
  private banner = ''
  private bannerT = 0
  private bridgeToast = false
  private runTime = 0
  private seed = 20261229
  /** Start stays locked until the 3D models load, fail, or time out. */
  assetsSettled = false
  best = Number(localStorage.getItem(STORAGE_BEST) || '0')
  onHud: ((hud: Hud) => void) | null = null
  onState: ((state: GameState) => void) | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, LOW_POWER ? 1.5 : 1.75))
    this.renderer.shadowMap.enabled = true
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.scene.background = new THREE.Color(GOLDEN_FOG)
    this.scene.fog = new THREE.Fog(GOLDEN_FOG, 22, 128)
    this.scene.add(this.sky.mesh, this.backdrop.mesh, this.particles.root)
    this.hemi = new THREE.HemisphereLight(0xfff4dc, 0x5a4632, 1.15)
    this.sun = new THREE.DirectionalLight(0xfff1d2, 1.45)
    this.sun.position.set(12, 22, 8)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(LOW_POWER ? 512 : 1024, LOW_POWER ? 512 : 1024)
    Object.assign(this.sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 70 })
    this.sun.shadow.camera.updateProjectionMatrix()
    this.sun.shadow.normalBias = 0.04
    this.fill = new THREE.DirectionalLight(0xb9d7ff, 0.55)
    this.fill.position.set(-14, 10, -8)
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill)
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xd9c4a0, transparent: true, opacity: 0.0, depthWrite: false })
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), puffMat.clone())
      puff.visible = false
      this.catchPuffs.add(puff)
    }
    this.scene.add(this.catchPuffs)
    this.world = new World(this.seed)
    this.scene.add(this.world.root)
    void loadFoodPack().then((pack) => this.world.applyFoods(pack))
    this.player = makeRunner(this.world.palette)
    this.auntie = makeAuntie(this.world.palette)
    this.scene.add(this.player, this.auntie)
    this.input = new Input(canvas)
    this.resize()
    window.addEventListener('resize', () => this.resize())
    this.world.update(0)
    this.placeActors(0, 0)
    this.loop()
  }

  /** Called once the page-load preload settles, with the parsed models or `null` for a fallback. */
  applyModels(
    runner: GLTF | null | undefined,
    chaser: GLTF | null | undefined,
    tower: GLTF | null | undefined,
    arch?: GLTF | null,
    portal?: GLTF | null,
  ): void {
    // A model that arrives after the timeout still replaces its fallback.
    if (this.world.towerStatus !== 'ready' && tower !== undefined && (tower || this.world.towerStatus === 'loading')) this.world.loadTower(tower)
    if (arch !== undefined) this.world.loadArch(arch)
    if (portal !== undefined) this.world.loadPortal(portal)
    if (this.characterStatus !== 'ready') this.applyRunner(runner)
    if (this.chaserStatus !== 'ready') this.applyChaser(chaser)
  }

  private applyRunner(runner: GLTF | null | undefined): void {
    if (runner === undefined) return
    if (!runner) {
      this.characterStatus = 'fallback'
      return
    }
    try {
      this.character.load(runner)
      this.scene.remove(this.player)
      this.scene.add(this.character.root)
      this.characterStatus = 'ready'
      this.placeCharacter(0)
      this.character.updateLighting(this.camera, this.characterFill())
    } catch (err) {
      this.characterStatus = 'fallback'
      console.warn('Animated runner unavailable, using fallback model.', err)
    }
  }

  private applyChaser(chaser: GLTF | null | undefined): void {
    if (chaser === undefined) return
    if (!chaser) {
      this.chaserStatus = 'fallback'
      return
    }
    try {
      this.chaser.load(chaser)
      const root = this.chaser.root
      root.position.copy(this.auntie.position)
      root.rotation.y = this.auntie.rotation.y
      root.visible = this.state === 'menu' ? this.auntie.visible : this.chasing || this.state === 'catching'
      this.scene.remove(this.auntie)
      this.auntie = root
      this.scene.add(root)
      this.chaserStatus = 'ready'
      this.chaser.reset(this.speed)
      if (this.auntie.visible && this.state !== 'menu') this.placeChaser(0)
      this.chaser.updateLighting(this.camera, this.characterFill())
    } catch (err) {
      this.chaserStatus = 'fallback'
      console.warn('Animated chaser unavailable, using fallback model.', err)
    }
  }

  start(from = 0, demo = false): void {
    if (!this.assetsSettled) return
    this.demo = demo
    this.seed = 20261229
    this.world.reset(this.seed)
    this.dist = from
    this.lane = 1
    this.laneX = 0
    this.y = 0
    this.vy = 0
    this.sliding = 0
    this.speed = START_SPEED + from * SPEED_PER_METER
    this.score = Math.floor(from)
    this.coins = 0
    this.combo = 0
    this.catchGap = CATCH_START
    this.lastMistake = -99
    this.lastHitDist = -999
    this.chasing = false
    this.rushT = 0
    this.catchT = 0
    this.catchLine = ''
    this.invuln = 1.2
    this.stumble = 0
    this.shield = false
    this.noodleT = 0
    this.magnetT = 0
    this.turnedSeg = -1
    this.turnWait = 0
    this.turnSettle = 0
    this.turnSettleDir = null
    this.jumpQueue = 0
    this.failReason = ''
    this.prevDist = from
    this.boarded = null
    this.comboTimer = 0
    this.input.clear()
    this.particles.reset()
    this.hideCatchPuffs()
    this.landmarkShown = ''
    this.banner = ''
    this.bannerT = 0
    this.bridgeToast = false
    this.toast = ''
    this.toastT = 0
    this.floats = []
    this.runTime = 0
    this.world.update(this.dist)
    const pose = this.world.path.pose(this.dist, 0)
    this.yaw = pose.yaw
    this.camYaw = pose.yaw
    this.roofLift = 0
    this.chaseShift = null
    this.character.reset(this.speed)
    this.chaser.reset(this.speed)
    this.player.rotation.set(0, 0, 0)
    this.player.scale.setScalar(1.18)
    this.auntie.rotation.set(0, 0, 0)
    this.auntie.visible = false
    this.camera.fov = 64
    this.camera.updateProjectionMatrix()
    this.camera.position.set(pose.x - pose.fx * 10.0, 4.55, pose.z - pose.fz * 10.0)
    this.camera.lookAt(pose.x + pose.fx * 9.2, 1.42, pose.z + pose.fz * 9.2)
    this.placeActors(0, 0)
    this.chase(0)
    if (this.auntie.visible) this.placeChaser(0)
    this.state = 'playing'
    this.onState?.(this.state)
    this.audio.unlock()
    if (from >= BRIDGE_START && from < TOAST_END) this.showBridgeToast()
  }

  pause(): void {
    if (this.state !== 'playing') return
    this.state = 'paused'
    this.onState?.(this.state)
  }

  resume(): void {
    if (this.state !== 'paused') return
    this.input.clear()
    this.state = 'playing'
    this.onState?.(this.state)
  }

  toMenu(): void {
    this.world.reset(this.seed)
    this.lane = 1
    this.laneX = 0
    this.yaw = 0
    this.chasing = false
    this.catchT = 0
    this.catchLine = ''
    this.character.reset(START_SPEED)
    this.chaser.reset(START_SPEED)
    this.particles.reset()
    this.hideCatchPuffs()
    this.state = 'menu'
    this.onState?.(this.state)
  }

  hud(): Hud {
    const stage = stageAt(this.dist)
    return {
      distance: this.dist,
      score: Math.floor(this.score),
      coins: this.coins,
      combo: this.combo,
      best: this.best,
      catchGap: this.catchGap,
      chasing: this.chasing && this.state !== 'menu',
      noodle: this.noodleT,
      doupi: this.shield ? 1 : 0,
      magnet: this.magnetT,
      toast: this.toastT > 0 ? this.toast : '',
      floats: this.floats.map((f) => ({ text: f.text, color: f.color })),
      turn: this.turnCue(),
      stageLabel: landmarkLabel(stage),
      banner: this.bannerT > 0 ? this.banner : '',
      catchLine: this.state === 'catching' ? this.catchLine : '',
    }
  }

  snapshot(): Record<string, unknown> {
    return {
      state: this.state,
      dist: this.dist,
      stage: stageAt(this.dist),
      score: this.score,
      lane: this.lane,
      speed: this.speed,
      failReason: this.failReason,
      turn: this.turnCue(),
      y: this.y,
      onRoof: this.world.surfaceY(this.dist, this.lane) > 0.4,
      surfaceY: this.world.surfaceY(this.dist, this.lane),
      foods: this.world.pickups.filter((p) => p.kind === 'food' && !p.taken && p.dist > this.dist - 4 && p.dist < this.dist + 40).map((p) => p.food),
      foodModels: this.world.foods.loaded,
      chopsticks: this.magnetT > 0,
      chopstickModel: this.world.chopsticks.status,
      drawCalls: this.renderer.info.render.calls,
      character: this.characterStatus,
      runTimeScale: this.character.timeScale,
      chaser: this.chaserStatus,
      chaserTimeScale: this.chaser.timeScale,
      chaserVisible: this.auntie.visible,
      chasing: this.chasing,
      catchGap: this.catchGap,
      catchT: this.catchT,
      catchLine: this.catchLine,
      cameraY: this.camera.position.y,
      cameraFov: this.camera.fov,
      tower: this.world.towerStatus,
      arch: this.world.archStatus,
      portal: this.world.portalStatus,
      neon: this.world.neonReady,
      night: nightAmount(this.dist),
      curveBend: this.world.path.locate(this.dist).seg.bend,
      errors: (window as unknown as { __WMR_ERRORS?: string[] }).__WMR_ERRORS ?? [],
    }
  }

  private turnWindow(): number {
    const cruise = Math.min(MAX_SPEED, START_SPEED + this.dist * SPEED_PER_METER)
    return THREE.MathUtils.clamp(cruise * TURN_WINDOW_SECONDS, TURN_WINDOW_MIN, TURN_WINDOW_MAX)
  }

  /** The corner whose input window is open and still unanswered. */
  private pendingTurn(early = 0): Corner | undefined {
    if (stageAt(this.dist) === 'bridge') return undefined
    const corner = this.world.path.cornerAfter(this.dist)
    if (!corner || corner.id === this.turnedSeg) return undefined
    return corner.dist - this.dist < this.turnWindow() + early ? corner : undefined
  }

  private turnCue(): TurnCue | null {
    if (this.state !== 'playing') return null
    const corner = this.pendingTurn()
    if (!corner) return null
    const left = corner.dist - this.dist
    return { dir: corner.dir, progress: THREE.MathUtils.clamp(1 - left / this.turnWindow(), 0, 1), urgent: left < 14 }
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = Math.min(0.033, (now - this.lastFrame) / 1000)
    this.lastFrame = now
    this.update(dt)
    this.sky.mesh.position.copy(this.camera.position)
    this.backdrop.follow(this.camera)
    this.renderer.render(this.scene, this.camera)
    this.onHud?.(this.hud())
    ;(window as unknown as { __WMR_READY?: boolean }).__WMR_READY = true
  }

  private update(dt: number): void {
    const actions = this.input.consume()
    for (const a of actions) {
      if (a === 'pause') {
        if (this.state === 'playing') this.pause()
        else if (this.state === 'paused') this.resume()
      }
    }
    if (this.state === 'menu') {
      this.dist = 8
      this.world.update(8)
      this.y = 0
      this.sliding = 0
      this.roofLift = 0
      this.character.reset(START_SPEED)
      this.chaser.reset(START_SPEED)
      if (this.chaser.loaded) {
        this.auntie.visible = true
      }
      this.placeActors(0, 0)
      this.menuCamera(dt)
      this.particles.update(dt, this.camera, this.runner().position, false, true)
      this.tintWorld()
      return
    }
    if (this.state === 'catching') {
      this.updateCatch(dt)
      return
    }
    if (this.state === 'over' && this.catchT > 0) {
      this.placeCatchCast(0)
      this.catchCamera(Math.max(dt, 0.016))
      this.updateCatchPuffs(dt)
      this.character.updateLighting(this.camera, this.characterFill())
      this.chaser.updateLighting(this.camera, this.characterFill())
      return
    }
    if (this.state !== 'playing') {
      this.followCamera(dt)
      if (this.auntie.visible) this.placeChaser(dt)
      this.character.updateLighting(this.camera, this.characterFill())
      this.chaser.updateLighting(this.camera, this.characterFill())
      return
    }
    this.runTime += dt
    this.speed = Math.min(MAX_SPEED, START_SPEED + this.dist * SPEED_PER_METER) * (this.noodleT > 0 ? 1.28 : 1)
    if (this.stumble > 0) this.speed *= 0.72
    this.handleActions(actions)
    if (this.demo) this.autoPlay()
    this.prevDist = this.dist
    this.dist += this.speed * dt
    this.turns(dt)
    this.score += (this.dist - this.prevDist) * (1 + this.combo * 0.05)
    this.world.update(this.dist)
    // Judge the train front before physics can lift the runner onto its roof.
    this.collideTrain()
    this.physics(dt)
    this.collect()
    this.collide()
    this.chase(dt)
    this.stageEvents()
    this.timers(dt)
    this.placeActors(this.runTime, dt)
    this.followCamera(dt)
    if (this.auntie.visible) this.placeChaser(dt)
    const hill = stageAt(this.dist) === 'hill'
    this.particles.update(dt, this.camera, this.runner().position, this.vy === 0, hill)
    this.applyCurve()
    patchCurve(this.scene)
    this.tintWorld()
    this.audio.step(this.runTime)
  }

  private runner(): THREE.Object3D {
    return this.character.loaded ? this.character.root : this.player
  }

  private takeTurn(corner: Corner): void {
    this.turnedSeg = corner.id
    this.turnWait = 0
    this.turnSettle = corner.dist + 10
    this.turnSettleDir = corner.dir === 'L' ? 'left' : 'right'
    this.float('漂亮的转弯！')
  }

  private handleActions(actions: Action[]): void {
    for (const a of actions) {
      if (a === 'left' || a === 'right') {
        const side: TurnDir = a === 'left' ? 'L' : 'R'
        // A slightly early press in the right direction still counts.
        const corner = this.pendingTurn(6)
        if (corner && corner.dir === side) this.takeTurn(corner)
        else if (this.pendingTurn()) this.float(corner?.dir === 'L' ? '要向左转！' : '要向右转！')
        else if (a === this.turnSettleDir && this.dist < this.turnSettle) this.turnSettleDir = null
        // Higher lane indexes lie to the left of the chase camera.
        else this.lane = THREE.MathUtils.clamp(this.lane + (a === 'left' ? 1 : -1), 0, LANE_X.length - 1)
      } else if (a === 'jump') {
        this.jumpQueue = 0.15
      } else if (a === 'slide') {
        this.jumpQueue = 0
        if (this.vy !== 0) this.vy = Math.min(this.vy, -24)
        this.sliding = SLIDE_DURATION
        this.audio.slide()
      }
    }
  }

  private autoPlay(): void {
    const corner = this.pendingTurn()
    if (corner && corner.dist - this.dist < 20) this.takeTurn(corner)
    const ahead = this.world.hazardAt(this.dist + this.speed * 0.25, this.lane, 1.5)
    if (!ahead || ahead.dist < this.dist) return
    if (ahead.kind === 'beam' || ahead.kind === 'height') this.sliding = Math.max(this.sliding, SLIDE_DURATION * 0.8)
    else if (this.vy === 0 && this.sliding <= 0) this.jumpQueue = 0.1
  }

  private physics(dt: number): void {
    const target: number = LANE_X[this.lane] ?? 0
    this.laneX += (target - this.laneX) * (1 - Math.exp(-LANE_LERP * dt))
    const roof = this.world.surfaceY(this.dist, this.lane)
    if (this.jumpQueue > 0) {
      this.jumpQueue -= dt
      if (this.vy === 0 || this.y <= roof + 0.08) {
        this.vy = JUMP_VELOCITY
        this.sliding = 0
        this.jumpQueue = 0
        this.audio.jump()
      }
    }
    if (this.sliding > 0) this.sliding -= dt
    const falling = this.vy < 0
    this.vy -= GRAVITY * dt
    this.y += this.vy * dt
    if (this.y <= roof) {
      if (falling) this.particles.emit(this.runner().position, 6)
      this.y = roof
      this.vy = 0
    } else if (roof > 0.2 && this.vy <= 0 && this.y < roof + 0.12) {
      this.y = roof
      this.vy = 0
    }
    this.invuln = Math.max(0, this.invuln - dt)
    this.stumble = Math.max(0, this.stumble - dt)
    this.comboTimer -= dt
    if (this.comboTimer <= 0) this.combo = 0
  }

  private collect(): void {
    for (const p of this.world.pickups) {
      if (p.taken) continue
      const magnet = this.magnetT > 0 && p.kind === 'food' && Math.abs(p.dist - this.dist) < 12 && Math.abs(p.y - (this.y + 0.8)) < 2.4
      const heightOk = Math.abs(p.y - (this.y + 0.75)) < 1.35 || magnet
      const near = Math.abs(p.dist - this.dist) < (magnet ? 12 : 1.2) && (p.lane === this.lane || magnet) && heightOk
      if (!near) continue
      p.taken = true
      if (p.mesh) p.mesh.visible = false
      if (p.kind === 'food') {
        this.coins += 1
        this.combo += 1
        this.comboTimer = 1.6
        this.score += 10 * (1 + this.combo * 0.1)
        this.audio.coin()
        const cue = COMBO_FLOATS.find((c) => c.at === this.combo)
        if (cue) this.float(cue.text, cue.color)
      } else if (p.kind === 'noodle') {
        this.noodleT = 5.2
        this.invuln = Math.max(this.invuln, 5.2)
        this.float('碳水爆发！', '#ffe08a')
        this.audio.power()
      } else if (p.kind === 'doupi') {
        this.shield = true
        this.float('豆皮护体！', '#f2d48a')
        this.audio.power()
      } else {
        this.magnetT = 8
        this.float('大筷子夹菜！', '#c4a06a')
        this.audio.power()
      }
    }
  }

  private collideTrain(): void {
    const h = this.world.collide(this.prevDist, this.dist, this.laneX)
    if (!h || h.kind !== 'train' || this.boarded === h.dist) return
    this.boarded = h.dist
    const ramp = this.dist <= h.dist + 2.9 || this.prevDist <= h.dist + 0.35
    // Front ramp, a jump, or stepping in from the side climbs onto the roof.
    if (this.invuln > 0 || this.noodleT > 0 || ramp || this.vy > 0 || this.y > 0.55 || this.prevDist > h.dist + 0.5) return
    this.hit('撞上障碍！', true)
  }

  private collide(): void {
    if (this.invuln > 0 || this.noodleT > 0) return
    const h = this.world.collide(this.prevDist, this.dist, this.laneX)
    if (!h || h.kind === 'train') return
    if ((h.kind === 'low' || h.kind === 'barrier') && this.y > 0.5) return
    if ((h.kind === 'beam' || h.kind === 'height') && (this.sliding > 0 || this.y > 1.7)) return
    h.alive = false
    h.mesh.visible = false
    this.hit(h.kind === 'beam' ? '灯笼横梁刮到了！' : h.kind === 'height' ? '撞上限高架！' : '绊了一跤！')
  }

  private hit(reason: string, hard = false): void {
    if (this.shield) {
      this.shield = false
      this.invuln = 1.1
      this.float('豆皮挡住了！')
      return
    }
    this.audio.crash()
    if (this.chasing || hard) {
      this.beginCatch(reason)
      return
    }
    this.lastMistake = this.runTime
    this.lastHitDist = this.dist
    this.chasing = true
    this.rushT = 0
    this.catchGap = CATCH_START
    this.auntie.visible = true
    this.chaseShift = null
    this.stumble = 0.85
    this.invuln = 1.2
    this.combo = 0
    this.float('大婶追上来了！')
  }

  private turns(dt: number): void {
    const corner = this.world.path.cornerAfter(this.prevDist)
    if (!corner || corner.id === this.turnedSeg) return
    const stop = corner.dist - 0.5
    const left = stop - this.prevDist
    // Ease off on the approach, then wait briefly at the corner for late input.
    if (left < 10) {
      this.speed *= THREE.MathUtils.lerp(0.35, 1, THREE.MathUtils.clamp(left / 10, 0, 1))
      this.dist = Math.min(stop, this.prevDist + this.speed * dt)
    }
    if (this.dist < stop) return
    if (this.demo) {
      this.takeTurn(corner)
      return
    }
    this.turnWait += dt
    if (this.turnWait > TURN_GRACE) this.fail(corner.dir === 'L' ? '没左转，冲下蛇山！' : '没右转，冲下蛇山！')
  }

  private chase(dt: number): void {
    if (!this.chasing) {
      this.auntie.visible = false
      this.catchGap = CATCH_START
      return
    }
    this.auntie.visible = true
    this.rushT += dt
    const safeFor = this.runTime - this.lastMistake
    const safeDist = this.dist - this.lastHitDist
    const escaping = safeFor > CHASE_ESCAPE_SECONDS || safeDist > CHASE_ESCAPE_METERS
    if (escaping) {
      this.catchGap = Math.min(CATCH_EXIT_GAP + 0.8, this.catchGap + dt * 2.4)
      if (this.catchGap >= CATCH_EXIT_GAP) {
        this.chasing = false
        this.auntie.visible = false
        this.catchGap = CATCH_START
        this.chaseShift = null
        this.float('大婶跑不动了！')
      }
      return
    }
    this.catchGap = Math.max(CATCH_TIGHT, this.catchGap - dt * CATCH_RUSH_RATE)
  }

  private stageEvents(): void {
    const label = landmarkLabel(stageAt(this.dist))
    if (label !== this.landmarkShown) {
      this.landmarkShown = label
      this.banner = label
      this.bannerT = 2.6
      this.audio.cheer()
    }
    if (this.bridgeToast && this.dist >= TOAST_END && stageAt(this.dist) === 'bridge') {
      this.bridgeToast = false
      this.toastT = 0
      this.toast = ''
    }
    if (!this.demo && this.runTime > 2 && Math.random() < 0.002) this.float(HUMOR_LINES[Math.floor(Math.random() * HUMOR_LINES.length)]!, '#fff6d8')
  }

  private timers(dt: number): void {
    this.noodleT = Math.max(0, this.noodleT - dt)
    this.magnetT = Math.max(0, this.magnetT - dt)
    this.toastT = Math.max(0, this.toastT - dt)
    this.bannerT = Math.max(0, this.bannerT - dt)
    this.floats = this.floats.filter((f) => {
      f.t -= dt
      return f.t > 0
    })
  }

  private beginCatch(reason: string): void {
    if (this.state !== 'playing') return
    if (this.demo) return
    this.state = 'catching'
    this.failReason = reason
    this.catchT = 0
    this.catchLine = CATCH_LINES[Math.floor(Math.random() * CATCH_LINES.length)]!
    this.chasing = true
    this.auntie.visible = true
    this.speed = 0
    this.vy = 0
    this.sliding = 0
    this.y = this.world.surfaceY(this.dist, this.lane)
    this.best = Math.max(this.best, Math.floor(this.score))
    localStorage.setItem(STORAGE_BEST, String(this.best))
    this.floats = []
    this.character.beginCinematic('fallen')
    this.chaser.beginCinematic('pin')
    const pose = this.world.path.runPose(this.dist, this.laneX)
    this.catchDustAt.set(pose.x, this.y, pose.z)
    this.particles.burst(this.catchDustAt, 40)
    this.spawnCatchPuffs()
    this.audio.crash()
    this.onState?.(this.state)
  }

  private updateCatch(dt: number): void {
    this.catchT += dt
    this.placeActors(this.runTime, dt)
    this.placeCatchCast(dt)
    this.catchCamera(dt)
    this.particles.update(dt, this.camera, this.runner().position, false, stageAt(this.dist) === 'hill')
    this.updateCatchPuffs(dt)
    this.tintWorld()
    if (this.catchT >= CATCH_CINEMATIC) this.finishCatch()
  }

  private spawnCatchPuffs(): void {
    this.catchPuffLife = 1
    this.catchPuffs.children.forEach((child, i) => {
      const puff = child as THREE.Mesh
      const a = (i / this.catchPuffs.children.length) * Math.PI * 2
      puff.position.set(this.catchDustAt.x + Math.cos(a) * 0.85, this.catchDustAt.y + 0.06, this.catchDustAt.z + 0.55 + Math.sin(a) * 0.55)
      puff.scale.setScalar(0.22 + (i % 3) * 0.06)
      puff.visible = true
      const mat = puff.material as THREE.MeshBasicMaterial
      mat.opacity = 0.42
    })
  }

  private updateCatchPuffs(dt: number): void {
    if (this.catchPuffLife <= 0) return
    this.catchPuffLife = Math.max(0, this.catchPuffLife - dt * 0.45)
    for (const child of this.catchPuffs.children) {
      const puff = child as THREE.Mesh
      puff.position.y += dt * 0.22
      puff.scale.multiplyScalar(1 + dt * 0.7)
      const mat = puff.material as THREE.MeshBasicMaterial
      mat.opacity = 0.42 * this.catchPuffLife
      puff.visible = this.catchPuffLife > 0.02
    }
  }

  private hideCatchPuffs(): void {
    this.catchPuffLife = 0
    for (const child of this.catchPuffs.children) child.visible = false
  }

  private placeCatchCast(dt: number): void {
    const pose = this.world.path.runPose(this.dist, this.laneX)
    const ground = this.world.groundHeightAt(this.dist)
    const runner = this.runner()
    runner.position.set(pose.x, this.y + ground, pose.z)
    runner.rotation.set(0, this.yaw, 0)
    if (this.character.loaded) this.character.updateCinematic(dt)
    else this.animateFallen(this.player, this.catchT)
    // Face-down pose lays the runner along +Z from the feet. Auntie stands beside the upper back, clear of the head.
    const press = THREE.MathUtils.clamp(this.catchT / 0.38, 0, 1)
    const along = THREE.MathUtils.lerp(0.22, 0.58, press)
    const side = THREE.MathUtils.lerp(0.62, 0.56, press)
    const fx = Math.sin(this.yaw)
    const fz = Math.cos(this.yaw)
    const rx = Math.cos(this.yaw)
    const rz = -Math.sin(this.yaw)
    this.auntie.position.set(pose.x + fx * along + rx * side, ground + 0.02, pose.z + fz * along + rz * side)
    this.auntie.rotation.set(0, this.yaw, 0)
    this.auntie.visible = true
    if (this.chaser.loaded) this.chaser.updateCinematic(dt)
    else this.animatePin(this.auntie, this.catchT)
    if (this.catchT < 0.18 || (this.catchT > 0.42 && this.catchT < 0.5)) this.particles.burst(this.catchDustAt, 10)
  }

  private catchCamera(dt: number): void {
    const pose = this.world.path.runPose(this.dist, this.laneX)
    const pull = THREE.MathUtils.clamp(this.catchT / 0.42, 0, 1)
    const ease = pull * pull * (3 - 2 * pull)
    this.camYaw = this.world.path.smoothYaw(this.dist, 12, 8)
    const fx = Math.sin(this.camYaw)
    const fz = Math.cos(this.camYaw)
    const back = THREE.MathUtils.lerp(10.0, 1.7, ease)
    const height = THREE.MathUtils.lerp(4.55, 2.55, ease) + this.y * 0.15
    const side = THREE.MathUtils.lerp(0, 2.55, ease)
    const shake = this.catchT < 0.55 ? (1 - this.catchT / 0.55) * 0.045 : 0.008
    const rx = Math.cos(this.camYaw)
    const rz = -Math.sin(this.camYaw)
    const tx = pose.x - fx * back - rx * side + Math.sin(this.catchT * 46) * shake
    const tz = pose.z - fz * back - rz * side + Math.cos(this.catchT * 39) * shake
    const ty = height + Math.sin(this.catchT * 51) * shake * 0.45
    const follow = Math.min(1, 12 * dt)
    this.camera.position.x += (tx - this.camera.position.x) * follow
    this.camera.position.y += (ty - this.camera.position.y) * follow
    this.camera.position.z += (tz - this.camera.position.z) * follow
    this.camera.fov = THREE.MathUtils.lerp(64, 42, ease)
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(pose.x + fx * 1.05, this.y + 0.28, pose.z + fz * 1.05)
    this.aimLights(pose)
  }

  private finishCatch(): void {
    if (this.state !== 'catching') return
    this.state = 'over'
    this.onState?.(this.state)
  }

  private fail(reason: string): void {
    if (this.state !== 'playing') return
    if (this.demo) return
    this.state = 'over'
    this.failReason = reason
    this.best = Math.max(this.best, Math.floor(this.score))
    localStorage.setItem(STORAGE_BEST, String(this.best))
    this.onState?.(this.state)
  }

  private showBridgeToast(): void {
    this.bridgeToast = true
    this.toast = '夜色里的武汉长江大桥，小龙虾就在桥面上！'
    this.toastT = 8
  }

  private float(text: string, color = '#fff6d8'): void {
    this.floats.push({ text, color, t: 1.7 })
    if (this.floats.length > 4) this.floats.shift()
  }

  /** Headless tests grant a power-up without waiting for its spawn. */
  debugGrant(kind: 'noodle' | 'doupi' | 'magnet'): void {
    if (kind === 'noodle') this.noodleT = 5.2
    else if (kind === 'doupi') this.shield = true
    else this.magnetT = 8
  }

  debugJump(): void {
    this.jumpQueue = 0.15
  }

  /** Headless tests force the next stumble or catch without waiting on a spawn. */
  debugHit(hard = false): void {
    if (this.state !== 'playing') return
    this.invuln = 0
    this.noodleT = 0
    this.hit(hard ? '撞上障碍！' : '绊了一跤！', hard)
  }

  private placeActors(t: number, dt: number): void {
    const pose = this.world.path.runPose(this.dist, this.laneX)
    this.yaw = this.world.path.smoothYaw(this.dist, 8, 4)
    if (this.character.loaded) this.placeCharacter(dt)
    else {
      this.player.position.set(pose.x, this.y, pose.z)
      this.player.rotation.y = this.yaw
      this.animateRunner(this.player, t, this.sliding > 0, this.y > 0.1)
    }
    if (!this.chaser.loaded && this.auntie.visible && this.state !== 'catching') this.animateRunner(this.auntie, t * 1.1, false, false)
    this.world.chopsticks.update(pose.x, this.y, pose.z, this.yaw, t, this.magnetT > 0 && this.state !== 'menu')
    if (this.state === 'menu') {
      this.chaseShift = null
      const chasePose = this.world.path.pose(Math.max(0, this.dist - CHASE_MAX_GAP), CHASE_SIDE_OFFSET)
      this.auntie.position.set(chasePose.x, this.chaser.loaded ? this.world.groundHeightAt(this.dist) : 0, chasePose.z)
      this.auntie.rotation.y = chasePose.yaw
    }
  }

  /** Runs after the camera moves so the chaser is framed for the view being rendered. */
  private placeChaser(dt: number): void {
    const runner = this.runner()
    let yaw = this.yaw
    if (this.chaseShift !== null) {
      const from = this.auntie.rotation.y
      const turn = THREE.MathUtils.euclideanModulo(this.yaw - from + Math.PI, Math.PI * 2) - Math.PI
      yaw = from + turn * (1 - Math.exp(-8 * dt))
    }
    if (this.chaser.loaded && dt > 0) {
      this.chaser.update(dt, { speed: this.speed, laneOffset: 0, airborne: false, sliding: false })
    }
    const pose = this.world.path.pose(this.dist, 0)
    // Distance from the player toward the chaser's side of the track, measured along the view.
    this.camera.updateMatrixWorld()
    const e = this.camera.matrixWorld.elements
    const along = CHASE_SCREEN_SIDE * (e[0]! * pose.rx + e[2]! * pose.rz)
    const lateral = (runner.position.x - pose.x) * pose.rx + (runner.position.z - pose.z) * pose.rz
    const trackRoom = Math.abs(along) > 0.5 ? (CHASE_EDGE - Math.sign(along) * lateral) / Math.abs(along) : CHASE_SIDE_OFFSET

    this.chaseShift = frameChaser({
      camera: this.camera,
      player: { root: runner, envelope: this.character.loaded ? this.character.envelope : FALLBACK_PLAYER_BOX },
      chaser: { root: this.auntie, envelope: this.chaser.loaded ? this.chaser.envelope : FALLBACK_CHASER_BOX },
      side: CHASE_SCREEN_SIDE,
      gap: Math.min(this.catchGap, CHASE_MAX_GAP),
      offset: CHASE_SIDE_OFFSET,
      previousOffset: this.chaseShift,
      dt,
      trackRoom,
      yaw,
      ground: this.chaser.loaded ? this.world.groundHeightAt(this.dist) : 0,
    })
  }

  private placeCharacter(dt: number): void {
    const pose = this.world.path.runPose(this.dist, this.laneX)
    const surface = this.state === 'menu' ? 0 : this.world.surfaceY(this.dist, this.lane)
    if (surface > 0.15) this.roofLift = (TRAIN_ROOF_TOP - ROOF_Y) * THREE.MathUtils.clamp(this.y / ROOF_Y, 0, 1)
    else if (this.y <= 0.02) this.roofLift = 0
    else this.roofLift *= Math.exp(-6 * dt)
    const ground = this.world.groundHeightAt(this.dist)
    const lift = this.roofLift + ground * Math.max(0, 1 - this.y / ROOF_Y)
    this.character.root.position.set(pose.x, this.y + lift, pose.z)
    this.character.root.rotation.y = this.yaw
    if (this.character.posing) return
    if (dt > 0) {
      this.character.update(dt, {
        speed: this.speed,
        laneOffset: (LANE_X[this.lane] ?? 0) - this.laneX,
        airborne: this.vy !== 0,
        sliding: this.sliding > 0,
      })
    }
  }

  private characterFill(): number {
    if (this.state === 'menu') return 1
    const night = nightAmount(this.dist)
    return 1.05 - night * 0.08
  }

  private animateRunner(g: THREE.Group, t: number, slide: boolean, air: boolean): void {
    const swing = Math.sin(t * 12) * (air ? 0.2 : 0.7)
    const { lArm, rArm, lLeg, rLeg, torso, body } = g.userData as Record<string, THREE.Object3D | undefined>
    if (lLeg) lLeg.rotation.x = air ? 0.6 : swing
    if (rLeg) rLeg.rotation.x = air ? -0.4 : -swing
    if (lArm) lArm.rotation.x = -swing
    if (rArm) rArm.rotation.x = swing
    if (torso) torso.rotation.x = slide ? 0.9 : 0.08
    if (body) body.position.y = (g === this.auntie ? 1.12 : 0.95) + Math.sin(t * 12) * 0.04
    const base = g === this.player ? 1.18 : 1.12
    g.scale.set(base, slide ? base * 0.62 : base, base)
  }

  private animateFallen(g: THREE.Group, t: number): void {
    const { lArm, rArm, lLeg, rLeg, torso, body } = g.userData as Record<string, THREE.Object3D | undefined>
    g.rotation.x = Math.PI / 2
    g.rotation.z = 0.08
    g.position.y = this.y + 0.18
    if (torso) torso.rotation.x = 0.2
    if (lArm) lArm.rotation.x = -0.8 + Math.sin(t * 11) * 0.4
    if (rArm) rArm.rotation.x = -0.5 - Math.sin(t * 11) * 0.35
    if (lLeg) lLeg.rotation.x = 0.4
    if (rLeg) rLeg.rotation.x = 0.15
    if (body) body.position.y = 0.35
    g.scale.set(1.18, 1.18, 1.18)
  }

  private animatePin(g: THREE.Group, t: number): void {
    const { lArm, rArm, torso, body } = g.userData as Record<string, THREE.Object3D | undefined>
    g.rotation.x = 0.7
    g.position.y = 0.15
    if (torso) torso.rotation.x = 0.45
    if (lArm) lArm.rotation.x = 0.9
    if (rArm) rArm.rotation.x = 0.95
    if (body) body.position.y = 1.02 + Math.sin(t * 8) * 0.03
    g.scale.setScalar(1.12)
  }

  private followCamera(dt: number): void {
    const pose = this.world.path.runPose(this.dist, this.laneX)
    const onRoof = this.y > 1.15
    const back = onRoof ? 8.6 : 10.0
    const bob = this.vy === 0 ? Math.sin(this.runTime * 13) * 0.02 : 0
    // Mid-high bird's-eye: more open track, less ground-hugging parallax.
    const height = onRoof ? this.y + 3.05 : 4.55 + this.y * 0.28 + bob
    // Swing around the runner through corners so the camera never cuts across the scenery.
    this.camYaw = this.world.path.smoothYaw(this.dist, 12, 8)
    const fx = Math.sin(this.camYaw)
    const fz = Math.cos(this.camYaw)
    const tx = pose.x - fx * back
    const tz = pose.z - fz * back
    const lift = height > this.camera.position.y ? 16 : 8
    this.camera.position.x += (tx - this.camera.position.x) * Math.min(1, 8 * dt)
    this.camera.position.y += (height - this.camera.position.y) * Math.min(1, lift * dt)
    this.camera.position.z += (tz - this.camera.position.z) * Math.min(1, 8 * dt)
    if (onRoof && this.camera.position.y < this.y + 1.35) this.camera.position.y = this.y + 1.35
    const center = this.world.path.runPose(this.dist, this.laneX * 0.3)
    this.camera.lookAt(center.x + fx * 8.6, onRoof ? this.y + 1.05 : 1.42 + this.y * 0.28, center.z + fz * 8.6)
    const cruise = THREE.MathUtils.clamp((this.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1)
    this.camera.fov = 64 + cruise * 4 + (this.noodleT > 0 ? 2 : 0)
    this.camera.updateProjectionMatrix()
    this.aimLights(pose)
  }

  /** Keeps the sun's shadow box on the runner, lit from behind and to one side of the view. */
  private aimLights(pose: Pose, yaw = this.camYaw): void {
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const cx = pose.x + fx * 3
    const cz = pose.z + fz * 3
    this.sun.target.position.set(cx, 0, cz)
    this.sun.target.updateMatrixWorld()
    this.sun.position.set(cx + fz * 14 - fx * 10, 20, cz - fx * 14 - fz * 10)
    this.fill.position.set(-fz * 12 + fx * 6, 9, fx * 12 + fz * 6)
  }

  private menuCamera(dt: number): void {
    const t = performance.now() * 0.00012
    const pose = this.world.path.pose(8, 0)
    const tower = this.world.tower.position
    this.camera.position.set(pose.x - 5 + Math.sin(t) * 0.6, 7.2, pose.z - 16)
    this.camera.lookAt(tower.x + 1, 12.4, tower.z)
    this.aimLights(pose, 0)
    void dt
  }

  private applyCurve(): void {
    const pose = this.world.path.pose(this.state === 'menu' ? 8 : this.dist, 0)
    const { seg, along } = this.world.path.locate(this.state === 'menu' ? 8 : this.dist)
    const next = this.world.path.segs.find((s) => s.start >= seg.start + seg.length)
    const t = THREE.MathUtils.clamp((along - (seg.length - 8)) / 8, 0, 1)
    const bend = next ? THREE.MathUtils.lerp(seg.bend, next.bend, t) : seg.bend
    const night = this.state === 'menu' ? 0 : nightAmount(this.dist)
    updateCurve(
      new THREE.Vector3(pose.x, 0, pose.z),
      new THREE.Vector3(pose.fx, 0, pose.fz),
      new THREE.Vector3(pose.rx, 0, pose.rz),
      bend,
      0.0008 + night * 0.0011,
    )
  }

  private tintWorld(): void {
    const night = this.state === 'menu' ? 0 : nightAmount(this.dist)
    const fogCol = new THREE.Color(GOLDEN_FOG).lerp(new THREE.Color(stageAt(this.dist) === 'bridge' ? NIGHT.bridgeFog : NIGHT.fog), night)
    ;(this.scene.background as THREE.Color).copy(fogCol)
    this.sky.mesh.visible = true
    this.backdrop.mesh.visible = true
    this.particles.root.visible = true
    this.sky.setNight(night)
    this.backdrop.setNight(night)
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(fogCol)
      this.scene.fog.near = this.state === 'menu' ? 48 : 22 + night * 4
      this.scene.fog.far = this.state === 'menu' ? 210 : 128 + night * 18
    }
    this.hemi.intensity = THREE.MathUtils.lerp(1.25, 0.95, night)
    this.sun.intensity = THREE.MathUtils.lerp(2.1, 1.15, night)
    this.sun.color.set(0xffc98a).lerp(new THREE.Color(NIGHT.sun), night)
    this.hemi.color.set(0xffe0c4).lerp(new THREE.Color(NIGHT.hemiSky), night)
    this.hemi.groundColor.set(0x6a5a48).lerp(new THREE.Color(NIGHT.hemiGround), night)
    this.character.updateLighting(this.camera, this.characterFill())
    if (this.auntie.visible) this.chaser.updateLighting(this.camera, this.characterFill())
  }

  private resize(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    this.camera.aspect = w / h
    this.world.viewAspect = this.camera.aspect
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
  }
}
