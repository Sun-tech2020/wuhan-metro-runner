import * as THREE from 'three'
import {
  CYCLE,
  DESPAWN_BEHIND,
  LANE_X,
  SPAWN_AHEAD,
  TRAIN_RAMP,
  TRAIN_REAR_RAMP,
  TURN_CLEAR_AFTER,
  TURN_CLEAR_BEFORE,
} from './constants.ts'
import {
  Palette,
  makeBarrier,
  makeDoupi,
  makeHeightBeam,
  makeJianghanCustoms,
  makeLanternBeam,
  makeLowStone,
  makeMagnet,
  makeNoodlePickup,
  makeTurtleTower,
  makeYellowCraneTower,
} from './models.ts'
import { ChopstickRig, FoodField, foodForDistance, type FoodDraw, type FoodKind, type FoodPack } from './foods.ts'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { TERRAIN_RADIUS, TERRAIN_Y, loadGateModel, loadTowerModel, makeTerrain, type GateModel, type TowerModel } from './landmark.ts'
import { BRIDGE_START, STREET_START } from './constants.ts'
import { dressBridgeNight, dressStreet, loadNeonPack, type NeonPack } from './neon.ts'
import { Path, bridgeWindow, cycleBase, headingYaw, stageAt, type Pose, type Segment } from './path.ts'
import { Rng } from './rng.ts'
import { Scenery } from './scenery.ts'
import { riverTexture } from './textures.ts'

const TOWER_HEIGHT = 28
const TOWER_SIDE = 28
const TOWER_AHEAD = 52
/** Distance from the track center to the outer edge of the roadside trees and turn gates. */
const TRACK_CLEARANCE = 10

export type HazardKind = 'low' | 'beam' | 'train' | 'barrier' | 'height'
export type PickupKind = 'food' | 'noodle' | 'doupi' | 'magnet'

export interface Hazard {
  dist: number
  length: number
  lanes: number[]
  kind: HazardKind
  alive: boolean
  /** The visible obstacle. Collision is ignored unless it is mounted in the scene. */
  mesh: THREE.Group
}

export interface Pickup {
  dist: number
  lane: number
  kind: PickupKind
  food?: FoodKind
  /** World height of the collectible center, including train-roof elevation. */
  y: number
  taken: boolean
  mesh?: THREE.Object3D
}

const ROOF_Y = 2.46

interface Chunk {
  key: string
  group: THREE.Group
  start: number
  end: number
}

export class World {
  readonly path: Path
  readonly root = new THREE.Group()
  readonly hazards: Hazard[] = []
  readonly pickups: Pickup[] = []
  readonly palette = new Palette()
  readonly foods = new FoodField()
  readonly chopsticks = new ChopstickRig()
  readonly tower = makeYellowCraneTower(this.palette)
  readonly customs = makeJianghanCustoms(this.palette)
  readonly tvTower = makeTurtleTower(this.palette)
  readonly river: THREE.Mesh
  readonly terrain = makeTerrain()
  private readonly scenery = new Scenery()
  towerStatus: 'loading' | 'ready' | 'fallback' = 'loading'
  archStatus: 'loading' | 'ready' | 'fallback' = 'loading'
  portalStatus: 'loading' | 'ready' | 'fallback' = 'loading'
  neonReady = false
  private neon: NeonPack | null = null
  private chopstickAsset: FoodPack['chopsticks'] = null
  viewAspect = 16 / 9
  private landmarkDist = 0
  private towerModel: TowerModel | null = null
  private readonly arch = new THREE.Group()
  private readonly portal = new THREE.Group()
  private archModel: GateModel | null = null
  private portalModel: GateModel | null = null
  private chunks: Chunk[] = []
  private built = new Set<string>()
  private rng: Rng
  private nextHazard = 28
  private nextCoin = 16
  private nextPower = 120

  constructor(seed: number) {
    this.path = new Path(seed)
    this.rng = new Rng(seed ^ 0x9e3779b9)
    const riverMap = riverTexture()
    riverMap.repeat.set(40, 40)
    this.river = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ map: riverMap, roughness: 0.25, metalness: 0.15, color: 0x7eb8cc }),
    )
    this.river.rotation.x = -Math.PI / 2
    this.river.position.y = -6.5
    this.river.visible = false
    this.tower.position.set(-22, 0, 38)
    this.tower.scale.setScalar(1.55)
    this.customs.visible = false
    this.tvTower.visible = false
    this.arch.visible = false
    this.portal.visible = false
    this.root.add(this.tower, this.arch, this.portal, this.customs, this.tvTower, this.river, this.terrain, this.foods.root, this.chopsticks.root)
    void loadNeonPack().then((pack) => {
      this.neon = pack
      this.neonReady = true
      this.rebuildDecorated()
    })
  }

  applyFoods(pack: FoodPack): void {
    this.foods.applyPack(pack)
    this.chopsticks.applyAsset(pack.chopsticks)
    this.chopstickAsset = pack.chopsticks
    if (!pack.chopsticks) return
    for (const p of this.pickups) {
      if (p.kind !== 'magnet') continue
      if (p.mesh) this.root.remove(p.mesh)
      p.mesh = this.makeChopstickPickup()
      this.root.add(p.mesh)
    }
  }

  /** Swaps in the GLB tower; the procedural one stays in place on any problem. */
  loadTower(gltf: GLTF | null): void {
    try {
      if (!gltf) throw new Error('tower model unavailable')
      const model = loadTowerModel(TOWER_HEIGHT, gltf)
      this.tower.clear()
      this.tower.add(model.root)
      this.towerModel = model
      this.towerStatus = 'ready'
      this.placeLandmarks(this.landmarkDist)
    } catch (err) {
      this.towerStatus = 'fallback'
      console.warn('Yellow Crane Tower model unavailable, using fallback model.', err)
    }
  }

  /** Places the Hubu arch once its GLB is parsed. */
  loadArch(gltf: GLTF | null): void {
    if (this.archStatus === 'ready') return
    try {
      if (!gltf) throw new Error('arch model unavailable')
      // Tightest measured hollow is ~0.335 of the unit width. 7.2m keeps every lane clear of the posts.
      this.archModel = loadGateModel(gltf, 0.335, 7.2)
      this.arch.clear()
      this.arch.add(this.archModel.root)
      this.archStatus = 'ready'
      this.placeLandmarks(this.landmarkDist)
    } catch (err) {
      this.archStatus = 'fallback'
      console.warn('Hubu archway unavailable.', err)
    }
  }

  /** Places the Yangtze bridge portal once its GLB is parsed. */
  loadPortal(gltf: GLTF | null): void {
    if (this.portalStatus === 'ready') return
    try {
      if (!gltf) throw new Error('portal model unavailable')
      // Center deck floor sits near 0.12 in model space. 7.2m keeps every lane inside the towers.
      this.portalModel = loadGateModel(gltf, 0.347, 7.2, 0.12)
      this.portal.clear()
      this.portal.add(this.portalModel.root)
      this.portalStatus = 'ready'
      this.placeLandmarks(this.landmarkDist)
    } catch (err) {
      this.portalStatus = 'fallback'
      console.warn('Bridge portal unavailable.', err)
    }
  }

  reset(seed: number): void {
    for (const c of this.chunks) this.dispose(c.group)
    this.chunks = []
    this.built.clear()
    for (const h of this.hazards) this.removeHazard(h)
    this.hazards.length = 0
    for (const p of this.pickups) if (p.mesh) this.root.remove(p.mesh)
    this.pickups.length = 0
    this.foods.reset()
    this.path.segs = []
    this.rng = new Rng(seed ^ 0x9e3779b9)
    this.nextHazard = 28
    this.nextCoin = 16
    this.nextPower = 120
    this.path.reset(seed)
  }

  update(playerDist: number): void {
    this.path.ensure(playerDist + SPAWN_AHEAD + 20)
    this.generateContent(playerDist, playerDist + SPAWN_AHEAD)
    this.syncChunks(playerDist)
    this.placeLandmarks(playerDist)
    this.animatePickups(playerDist)
  }

  /**
   * Visible obstacle touching a runner at lateral offset `laneX` who moved from `from` to `to`.
   * Testing the actual offset keeps what the player sees and what collides in agreement.
   */
  collide(from: number, to: number, laneX: number): Hazard | undefined {
    return this.hazards.find((h) => {
      if (!isLive(h)) return false
      // Models are centered on `dist`, except trains, which start there.
      if (h.kind === 'train') {
        return to > h.dist - 0.3 && from < h.dist + h.length - 0.5 && Math.abs(laneX - LANE_X[h.lanes[0]!]!) < 1.0
      }
      if (to < h.dist - 0.45 || from > h.dist + 0.4) return false
      if (h.lanes.length === LANE_X.length) return true
      return h.lanes.some((l) => Math.abs(laneX - LANE_X[l]!) < 0.85)
    })
  }

  hazardAt(dist: number, lane: number, window = 0.85): Hazard | undefined {
    return this.hazards.find(
      (h) => isLive(h) && h.lanes.includes(lane) && dist > h.dist - window && dist < h.dist + h.length + window * 0.2,
    )
  }

  trainUnder(dist: number, lane: number): Hazard | undefined {
    return this.hazards.find(
      (h) => isLive(h) && h.kind === 'train' && h.lanes.includes(lane) && dist >= h.dist && dist <= h.dist + h.length,
    )
  }

  /** Walkable height: track, front ramp, roof, then a short rear drop back to the rails. */
  surfaceY(dist: number, lane: number): number {
    const train = this.trainUnder(dist, lane)
    if (!train) return 0
    const into = dist - train.dist
    const remain = train.dist + train.length - dist
    if (into < TRAIN_RAMP) return ROOF_Y * THREE.MathUtils.clamp(into / TRAIN_RAMP, 0, 1)
    if (remain < TRAIN_REAR_RAMP) return ROOF_Y * THREE.MathUtils.clamp(remain / TRAIN_REAR_RAMP, 0, 1)
    return ROOF_Y
  }

  /** Outdoor track stays at ground level for the whole landmark loop. */
  groundHeightAt(_dist: number): number {
    return 0
  }

  private generateContent(playerDist: number, until: number): void {
    while (this.nextCoin < until) {
      const lane = this.rng.int(0, 2)
      const n = this.rng.int(3, 6)
      const bend = this.path.cornerAfter(this.nextCoin - 6)
      // Leave the painted turn arrows uncovered.
      if (this.nextCoin > playerDist - 6 && !(bend && bend.dist - this.nextCoin < 34)) {
        for (let i = 0; i < n; i++) this.addPickup(this.nextCoin + i * 1.45, lane, 'food')
      }
      this.nextCoin += this.rng.range(10, 16)
    }
    while (this.nextPower < until) {
      const kind = this.rng.pick(['noodle', 'doupi', 'magnet'] as const)
      if (this.nextPower > playerDist - 6) this.addPickup(this.nextPower, this.rng.int(0, 2), kind)
      this.nextPower += this.rng.range(90, 140)
    }
    while (this.nextHazard < until) {
      const dist = this.nextHazard
      const stage = stageAt(dist)
      const corner = this.path.cornerAfter(dist - TURN_CLEAR_AFTER, TURN_CLEAR_BEFORE + 60)
      if (corner && corner.dist - dist < TURN_CLEAR_BEFORE) {
        this.nextHazard = corner.dist + TURN_CLEAR_AFTER + 1
        continue
      }
      const bridge = bridgeWindow(dist)
      if (dist > bridge.start - 8 && dist < bridge.end + 6) {
        this.nextHazard = bridge.end + 10
        continue
      }
      const visible = dist > playerDist - 6
      const loop = Math.floor(dist / CYCLE)
      if (stage === 'hill' || loop === 0) {
        if (this.rng.chance(0.58)) {
          const lane = this.rng.int(0, 2)
          const lanes = this.rng.chance(0.5) ? [lane, (lane + 1) % 3] : [lane]
          if (visible) this.addHazard(dist, lanes, 'low', 0.8)
        } else if (visible) this.addHazard(dist, [0, 1, 2], 'beam', 0.7)
      } else if (this.rng.chance(0.55)) {
        const lane = this.rng.int(0, 2)
        const lanes = this.rng.chance(0.5) ? [lane, (lane + 1) % 3] : [lane]
        if (visible) this.addHazard(dist, lanes, stage === 'street' ? 'barrier' : 'low', 0.8)
      } else if (visible) this.addHazard(dist, [0, 1, 2], stage === 'street' ? 'height' : 'beam', 0.7)
      // Later loops tighten spacing so the landmark circuit ramps without a metro stage.
      const gap = stage === 'hill' ? this.rng.range(17, 23) : this.rng.range(16, 22)
      this.nextHazard += Math.max(12, gap - loop * 1.1)
    }
  }

  private addHazard(dist: number, lanes: number[], kind: HazardKind, length: number): void {
    const mesh = this.makeHazardMesh(dist, lanes, kind, length)
    this.root.add(mesh)
    this.hazards.push({ dist, length, lanes, kind, alive: true, mesh })
  }

  private makeHazardMesh(dist: number, lanes: number[], kind: HazardKind, length: number): THREE.Group {
    const holder = new THREE.Group()
    const pose = this.path.pose(kind === 'train' ? dist + length / 2 : dist, 0)
    holder.position.set(pose.x, this.groundHeightAt(dist), pose.z)
    holder.rotation.y = headingYaw(pose.heading)
    if (kind === 'low' || kind === 'barrier') {
      for (const lane of lanes) {
        const mesh = kind === 'low' ? makeLowStone(this.palette) : makeBarrier(this.palette)
        mesh.position.x = LANE_X[lane]!
        holder.add(mesh)
      }
    } else holder.add(kind === 'beam' ? makeLanternBeam(this.palette) : makeHeightBeam(this.palette))
    return holder
  }

  private removeHazard(h: Hazard): void {
    h.alive = false
    this.root.remove(h.mesh)
    this.dispose(h.mesh)
  }

  private makeChopstickPickup(): THREE.Object3D {
    if (!this.chopstickAsset) return makeMagnet(this.palette)
    const mesh = new THREE.Mesh(this.chopstickAsset.geometry, this.chopstickAsset.material)
    mesh.castShadow = true
    mesh.scale.setScalar(0.85)
    return mesh
  }

  private addPickup(dist: number, lane: number, kind: PickupKind, y?: number): void {
    if (kind === 'food') {
      const food = foodForDistance(dist, this.rng.int(0, 7))
      const height = y ?? 0.48
      this.pickups.push({ dist, lane, kind, food, y: height, taken: false })
      return
    }
    const mesh = kind === 'noodle' ? makeNoodlePickup(this.palette) : kind === 'doupi' ? makeDoupi(this.palette) : this.makeChopstickPickup()
    this.pickups.push({ dist, lane, kind, y: y ?? 0.9, taken: false, mesh })
    this.root.add(mesh)
  }

  private syncChunks(playerDist: number): void {
    this.path.ensure(playerDist + SPAWN_AHEAD)
    for (const seg of this.path.segs) {
      const end = seg.start + seg.length
      if (end < playerDist - DESPAWN_BEHIND) continue
      if (seg.start > playerDist + SPAWN_AHEAD) break
      const key = `${seg.start.toFixed(2)}`
      if (this.built.has(key)) continue
      const group = this.buildSegment(seg)
      this.root.add(group)
      this.chunks.push({ key, group, start: seg.start, end })
      this.built.add(key)
    }
    const keep: Chunk[] = []
    for (const c of this.chunks) {
      if (c.end < playerDist - DESPAWN_BEHIND) {
        this.root.remove(c.group)
        this.dispose(c.group)
        this.built.delete(c.key)
      } else keep.push(c)
    }
    this.chunks = keep
    while (this.hazards[0] && this.hazards[0].dist + this.hazards[0].length < playerDist - 20) this.removeHazard(this.hazards.shift()!)
    while (this.pickups[0] && this.pickups[0].dist < playerDist - 20) {
      const gone = this.pickups.shift()!
      if (gone.mesh) this.root.remove(gone.mesh)
    }
  }

  private buildSegment(seg: Segment): THREE.Group {
    const g = new THREE.Group()
    const mid = seg.start + seg.length / 2
    const stage = stageAt(mid)
    if (stage === 'bridge') {
      this.scenery.bridge(g, seg)
      dressBridgeNight(g, seg, this.neon)
      return g
    }
    this.scenery.hill(g, seg, this.path)
    if (stage === 'street') dressStreet(g, seg, this.neon)
    return g
  }

  private rebuildDecorated(): void {
    for (const c of this.chunks) {
      this.root.remove(c.group)
      this.dispose(c.group)
    }
    this.chunks = []
    this.built.clear()
  }

  private placeLandmarks(playerDist: number): void {
    this.landmarkDist = playerDist
    const pose = this.path.pose(playerDist, 0)
    const bridge = bridgeWindow(playerDist)
    // Near the bridge the ground disc is anchored so its rim forms the riverbank at the bridgehead.
    const shore = playerDist > bridge.start - 280
    const anchor = shore ? this.path.pose(bridge.start, 0) : pose
    const inset = shore ? TERRAIN_RADIUS + 2 : 0
    this.terrain.visible = playerDist < bridge.start + 30
    this.terrain.position.set(anchor.x - anchor.fx * inset, TERRAIN_Y, anchor.z - anchor.fz * inset)
    this.tower.visible = stageAt(playerDist) === 'hill'
    this.placeGate(this.arch, this.archModel, playerDist, STREET_START + 22, 78)
    this.placeGate(this.portal, this.portalModel, playerDist, BRIDGE_START + 8, 70)
    if (this.towerModel) this.placeTowerModel(this.towerModel, pose, playerDist)
    else {
      this.tower.scale.setScalar(1.35)
      this.tower.position.set(pose.x - pose.rx * 26 + pose.fx * 46, 0, pose.z - pose.rz * 26 + pose.fz * 46)
    }
    const showSkyline = playerDist > bridge.start - 30 && playerDist < bridge.end + 10
    this.customs.visible = showSkyline
    this.tvTower.visible = showSkyline
    const left = this.path.pose(playerDist + 52, 0)
    const right = this.path.pose(playerDist + 62, 0)
    this.customs.scale.setScalar(1.58)
    this.tvTower.scale.setScalar(1.02)
    this.customs.position.set(left.x - left.rx * 28, -2.6, left.z - left.rz * 28)
    this.tvTower.position.set(right.x + right.rx * 27, -4.8, right.z + right.rz * 27)
    this.customs.rotation.y = left.heading * (Math.PI / 2) + Math.PI
    this.tvTower.rotation.y = right.heading * (Math.PI / 2)
    const openWater = shore && playerDist < bridge.end + 16
    this.river.visible = openWater
    this.river.position.set(pose.x, -7.2, pose.z)
    const map = (this.river.material as THREE.MeshStandardMaterial).map
    if (map) {
      map.offset.x = (playerDist * 0.01) % 1
      map.offset.y = (performance.now() * 0.00002) % 1
    }
  }

  /** Parks a gate on the current loop so the runner passes through its center opening. */
  private placeGate(group: THREE.Group, model: GateModel | null, playerDist: number, localAt: number, range: number): void {
    if (!model) {
      group.visible = false
      return
    }
    const at = cycleBase(playerDist) + localAt
    const pose = this.path.pose(at, 0)
    group.position.set(pose.x, 0, pose.z)
    // Authored fronts face +Z. Yaw PI turns that face, and its readable plaque, back toward the chase camera.
    group.rotation.y = headingYaw(pose.heading) + Math.PI
    group.visible = Math.abs(playerDist - at) < range || Math.abs(playerDist - (at - CYCLE)) < range
    void model
  }

  private placeTowerModel(model: TowerModel, pose: Pose, playerDist: number): void {
    // Narrow screens get a smaller tower tucked nearer the track so it stays in frame.
    const wide = THREE.MathUtils.clamp((this.viewAspect - 0.6) / 1.0, 0, 1)
    const scale = 0.9 + 0.1 * wide
    const side = Math.max(TRACK_CLEARANCE + model.radius * scale, TOWER_SIDE * wide)
    const ahead = TOWER_AHEAD + (1 - wide) * 56
    const dir = this.towerSide(playerDist)
    const yaw = headingYaw(pose.heading)
    this.tower.scale.setScalar(scale)
    this.tower.position.set(
      pose.x + pose.rx * side * dir + pose.fx * ahead,
      TERRAIN_Y - 0.1,
      pose.z + pose.rz * side * dir + pose.fz * ahead,
    )
    // Hand over to the river and its skyline as the bridge approach opens.
    // Hide it before it would drift out over the river.
    const headAt = bridgeWindow(playerDist).start
    const head = this.path.pose(headAt, 0)
    const inland = (head.x - this.tower.position.x) * head.fx + (head.z - this.tower.position.z) * head.fz
    this.tower.visible = stageAt(playerDist) === 'hill' && (playerDist < headAt - 200 || inland > model.radius * 0.5)
    // Turn a little toward the track for a three-quarter view.
    this.tower.rotation.y = yaw - dir * 0.4
  }

  /** Keeps the tower on the outside of the next turn so it never lands on the upcoming track. */
  private towerSide(playerDist: number): number {
    this.path.ensure(playerDist + 200)
    for (const seg of this.path.segs) {
      if (seg.start + seg.length <= playerDist) continue
      if (seg.turn) return seg.turn === 'R' ? 1 : -1
    }
    return -1
  }

  private animatePickups(playerDist: number): void {
    const t = performance.now() * 0.004
    const drawn: FoodDraw[] = []
    for (const p of this.pickups) {
      const live = !p.taken && p.dist >= playerDist - 8 && p.dist <= playerDist + SPAWN_AHEAD
      if (p.kind === 'food') {
        if (!live || !p.food) continue
        const pose = this.path.pose(p.dist, LANE_X[p.lane]!)
        drawn.push({
          kind: p.food,
          x: pose.x,
          y: p.y + Math.sin(t + p.dist) * 0.1,
          z: pose.z,
          yaw: pose.yaw,
          spin: t * 1.4 + p.dist,
        })
        continue
      }
      if (!p.mesh) continue
      if (!live) {
        p.mesh.visible = false
        continue
      }
      p.mesh.visible = true
      const pose = this.path.pose(p.dist, LANE_X[p.lane]!)
      p.mesh.position.set(pose.x, p.y + Math.sin(t + p.dist) * 0.12, pose.z)
      p.mesh.rotation.y += 0.04
    }
    this.foods.sync(drawn)
  }

  private dispose(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
      }
    })
  }
}

function isLive(h: Hazard): boolean {
  return h.alive && h.mesh.visible && h.mesh.parent !== null
}
