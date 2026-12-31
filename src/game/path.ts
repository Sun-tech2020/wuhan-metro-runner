import { BRIDGE_END, BRIDGE_START, CYCLE, STREET_START } from './constants.ts'
import { Rng } from './rng.ts'

export type TurnDir = 'L' | 'R'
export type StageId = 'hill' | 'street' | 'bridge'

export interface Segment {
  start: number
  length: number
  heading: number
  ox: number
  oz: number
  turn: TurnDir | null
  /** Visual far-track bend. Positive curves toward local +X. Gameplay path stays straight. */
  bend: number
}

export interface Pose {
  x: number
  z: number
  yaw: number
  heading: number
  fx: number
  fz: number
  rx: number
  rz: number
  stage: StageId
}

export interface Corner {
  /** Start of the segment that ends in this corner; identifies the turn. */
  id: number
  dist: number
  dir: TurnDir
  /** Heading travelled into the corner. */
  heading: number
  x: number
  z: number
}

/** Half-length of the arc the runner follows through a corner. */
const CORNER_ARC = 4

const FWD: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
]
// Points toward screen left in Three.js's right-handed space; kept so scenery placement is stable.
const RIGHT: Array<[number, number]> = [
  [1, 0],
  [0, -1],
  [-1, 0],
  [0, 1],
]

// Increasing headings rotate toward screen left, as seen by the chase camera.
export function headingYaw(heading: number): number {
  return heading * (Math.PI / 2)
}

export function cycleLocal(dist: number): number {
  return ((dist % CYCLE) + CYCLE) % CYCLE
}

export function cycleBase(dist: number): number {
  return dist - cycleLocal(dist)
}

export function bridgeWindow(dist: number): { start: number; end: number } {
  const base = cycleBase(dist)
  return { start: base + BRIDGE_START, end: base + BRIDGE_END }
}

export function stageAt(dist: number): StageId {
  const local = cycleLocal(dist)
  if (local < STREET_START) return 'hill'
  if (local < BRIDGE_START) return 'street'
  return 'bridge'
}

export function landmarkLabel(stage: StageId): string {
  if (stage === 'hill') return '蛇山 · 黄鹤楼'
  if (stage === 'street') return '户部巷 · 江汉路'
  return '武汉长江大桥'
}

/** 0 is golden dusk, 1 is neon night. */
export function nightAmount(dist: number): number {
  const local = cycleLocal(dist)
  if (local < STREET_START) {
    if (dist < STREET_START) return 0
    return Math.max(0, 1 - local / 56)
  }
  if (local < BRIDGE_START) {
    const t = (local - STREET_START) / (BRIDGE_START - STREET_START)
    return t * t * (3 - 2 * t)
  }
  const remain = BRIDGE_END - local
  if (remain < 36) return remain / 36
  return 1
}

export class Path {
  readonly corners: Corner[] = []
  segs: Segment[] = []
  private rng: Rng
  private nextTurnAt = 88
  private heading = 0
  private ox = 0
  private oz = 0
  private dist = 0

  constructor(seed: number) {
    this.rng = new Rng(seed)
    this.ensure(SPAWN_SAFE)
  }

  reset(seed: number): void {
    this.segs = []
    this.corners.length = 0
    this.rng = new Rng(seed)
    this.nextTurnAt = 88
    this.heading = 0
    this.ox = 0
    this.oz = 0
    this.dist = 0
    this.ensure(SPAWN_SAFE)
  }

  ensure(until: number): void {
    while (this.dist < until) this.pushSegment()
  }

  locate(dist: number): { seg: Segment; along: number } {
    this.ensure(dist + 40)
    let lo = 0
    let hi = this.segs.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.segs[mid]!.start <= dist) lo = mid
      else hi = mid - 1
    }
    const seg = this.segs[lo]!
    return { seg, along: Math.max(0, dist - seg.start) }
  }

  /** First corner at or beyond `dist`, looking at least `range` meters ahead. */
  cornerAfter(dist: number, range = 100): Corner | undefined {
    this.ensure(dist + range)
    return this.corners.find((c) => c.dist >= dist)
  }

  /** Pose for a moving actor: cuts each 90° corner along a smooth arc. */
  runPose(dist: number, laneX: number): Pose {
    const pose = this.pose(dist, laneX)
    const corner = this.cornerAfter(dist - CORNER_ARC, 0)
    if (!corner || corner.dist - dist > CORNER_ARC) return pose
    const a = this.pose(corner.dist - CORNER_ARC, laneX)
    const b = this.pose(corner.dist + CORNER_ARC, laneX)
    const cx = corner.x + (a.rx + b.rx) * laneX
    const cz = corner.z + (a.rz + b.rz) * laneX
    const t = (dist - corner.dist + CORNER_ARC) / (CORNER_ARC * 2)
    const u = 1 - t
    pose.x = u * u * a.x + 2 * u * t * cx + t * t * b.x
    pose.z = u * u * a.z + 2 * u * t * cz + t * t * b.z
    return pose
  }

  /** Heading angle that eases through each corner between `before` meters ahead of it and `after` beyond it. */
  smoothYaw(dist: number, before: number, after: number): number {
    const { seg } = this.locate(dist)
    const corner = this.cornerAfter(dist - after, before)
    if (!corner || corner.dist - dist > before) return headingYaw(seg.heading)
    const t = smooth((dist - corner.dist + before) / (before + after))
    return headingYaw(corner.heading) + turnSign(corner.dir) * (Math.PI / 2) * t
  }

  /** Horizontal distance from a world point to the nearest track centerline. */
  distanceTo(x: number, z: number): number {
    let best = Infinity
    for (const seg of this.segs) {
      const [fx, fz] = FWD[seg.heading]!
      const along = Math.min(seg.length, Math.max(0, (x - seg.ox) * fx + (z - seg.oz) * fz))
      best = Math.min(best, Math.hypot(x - seg.ox - fx * along, z - seg.oz - fz * along))
    }
    return best
  }

  pose(dist: number, laneX: number): Pose {
    const { seg, along } = this.locate(dist)
    const [fx, fz] = FWD[seg.heading]!
    const [rx, rz] = RIGHT[seg.heading]!
    return {
      x: seg.ox + fx * along + rx * laneX,
      z: seg.oz + fz * along + rz * laneX,
      yaw: headingYaw(seg.heading),
      heading: seg.heading,
      fx,
      fz,
      rx,
      rz,
      stage: stageAt(dist),
    }
  }

  private pushSegment(): void {
    const stage = stageAt(this.dist)
    const bridgeAt = cycleBase(this.dist) + BRIDGE_START
    let length = this.rng.range(26, 40)
    let turn: TurnDir | null = null
    if (stage === 'hill' && this.nextTurnAt < cycleBase(this.dist) + 64) {
      this.nextTurnAt = this.dist + this.rng.range(72, 108)
    }
    const canTurn = (stage === 'hill' || stage === 'street') && this.dist >= this.nextTurnAt && this.dist < bridgeAt - 70
    if (canTurn) {
      length = this.rng.range(18, 24)
      turn = this.rng.chance(0.5) ? 'R' : 'L'
      this.nextTurnAt = this.dist + length + this.rng.range(62, 96)
    }
    if (stage === 'bridge') length = Math.min(length, cycleBase(this.dist) + BRIDGE_END - this.dist)
    else if (this.dist + length > bridgeAt && this.dist < bridgeAt) length = bridgeAt - this.dist
    if (length < 8) length = 8
    const bend = stage === 'hill' ? (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(0.0024, 0.0038) : (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(0.0085, 0.012)
    const seg: Segment = {
      start: this.dist,
      length,
      heading: this.heading,
      ox: this.ox,
      oz: this.oz,
      turn,
      bend,
    }
    this.segs.push(seg)
    const [fx, fz] = FWD[this.heading]!
    this.ox += fx * length
    this.oz += fz * length
    this.dist += length
    if (turn) {
      this.corners.push({ id: seg.start, dist: this.dist, dir: turn, heading: this.heading, x: this.ox, z: this.oz })
      this.heading = nextHeading(this.heading, turn)
    }
  }
}

const SPAWN_SAFE = 140

function turnSign(dir: TurnDir): number {
  return dir === 'L' ? 1 : -1
}

function nextHeading(heading: number, dir: TurnDir): number {
  return (heading + turnSign(dir) + 4) % 4
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
