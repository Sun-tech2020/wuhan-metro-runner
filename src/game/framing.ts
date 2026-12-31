import * as THREE from 'three'

export interface FramedBody {
  root: THREE.Object3D
  /** Root-space points bounding the body. */
  envelope: readonly THREE.Vector3[]
}

export interface ChaseFraming {
  camera: THREE.PerspectiveCamera
  player: FramedBody
  chaser: FramedBody
  /** +1 for screen right, -1 for screen left. */
  side: number
  /** Preferred trailing distance and lateral offset, in meters. */
  gap: number
  offset: number
  /** Lateral offset used on the previous frame, for smoothing. The safe bounds still apply. */
  previousOffset: number | null
  dt: number
  /** Furthest lateral offset that stays on the track; ignored when separation needs more. */
  trackRoom: number
  yaw: number
  ground: number
}

/** Clear space kept between both silhouettes, in view-slope units (x / depth). */
const SEPARATION = 0.012
/** Share of the half view width the chaser's outer edge may reach. */
const FRAME_LIMIT = 0.9
const MIN_GAP = 0.8

const point = new THREE.Vector3()
const right = new THREE.Vector3()
const ahead = new THREE.Vector3()
const base = new THREE.Vector3()

/**
 * Places the chaser trailing the player and wholly to one side of them on screen.
 * The solve runs in the live camera frame, so turns and lane changes cannot make the
 * silhouettes overlap. Returns the lateral offset applied.
 */
export function frameChaser(f: ChaseFraming): number {
  const { camera, player, chaser, side } = f
  camera.updateMatrixWorld()
  player.root.updateMatrixWorld(true)
  // The chase camera never rolls, so its right axis is level and moving along it only shifts view X.
  right.setFromMatrixColumn(camera.matrixWorld, 0).normalize()
  ahead.crossVectors(THREE.Object3D.DEFAULT_UP, right)

  let playerEdge = -Infinity
  for (const p of player.envelope) {
    point.copy(p).applyMatrix4(player.root.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    playerEdge = Math.max(playerEdge, (side * point.x) / Math.max(0.5, -point.z))
  }
  const inner = playerEdge + SEPARATION
  const outer = FRAME_LIMIT / camera.projectionMatrix.elements[0]!

  chaser.root.rotation.set(0, f.yaw, 0)
  const cos = Math.cos(f.yaw)
  const sin = Math.sin(f.yaw)
  const scale = chaser.root.scale
  let minShift = 0
  let maxShift = 0
  const solve = (gap: number): void => {
    base.copy(player.root.position).addScaledVector(ahead, -gap)
    base.y = f.ground
    minShift = -Infinity
    maxShift = Infinity
    for (const p of chaser.envelope) {
      const x = p.x * scale.x
      const z = p.z * scale.z
      point.set(base.x + x * cos + z * sin, base.y + p.y * scale.y, base.z - x * sin + z * cos)
      point.applyMatrix4(camera.matrixWorldInverse)
      const depth = Math.max(0.5, -point.z)
      const px = side * point.x
      minShift = Math.max(minShift, inner * depth - px)
      maxShift = Math.min(maxShift, outer * depth - px)
    }
  }
  // On narrow screens, find the longest trailing gap at which both bodies fit side by side.
  const gap = Math.max(MIN_GAP, f.gap)
  solve(gap)
  if (minShift > maxShift) {
    let fits = MIN_GAP
    let tight = gap
    for (let i = 0; i < 8; i++) {
      const mid = (fits + tight) / 2
      solve(mid)
      if (minShift <= maxShift) fits = mid
      else tight = mid
    }
    solve(fits)
  }

  const high = THREE.MathUtils.clamp(f.trackRoom, minShift, Math.max(minShift, maxShift))
  const target = THREE.MathUtils.clamp(f.offset, minShift, high)
  let shift = target
  if (f.previousOffset !== null) {
    const eased = f.previousOffset + (target - f.previousOffset) * (1 - Math.exp(-10 * f.dt))
    shift = THREE.MathUtils.clamp(eased, minShift, Math.max(minShift, maxShift))
  }
  chaser.root.position.copy(base).addScaledVector(right, side * shift)
  chaser.root.updateMatrixWorld(true)
  return shift
}
