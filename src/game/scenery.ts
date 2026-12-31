import * as THREE from 'three'
import { bridgeWindow, headingYaw, type Path, type Segment } from './path.ts'
import { Rng } from './rng.ts'
import { asphaltTexture, bluestoneTexture, plaqueTexture, redWallTexture, roofTileTexture, trussTexture, turnDecalTexture, turnSignTexture } from './textures.ts'

export const LOW_POWER = matchMedia('(pointer: coarse)').matches
const ROAD_HALF = 4.3
const RAIL = 4.85

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 7, 1, true)
const CYL_SOLID = new THREE.CylinderGeometry(0.5, 0.5, 1, 7)
const BLOB = new THREE.IcosahedronGeometry(0.5, LOW_POWER ? 0 : 1)
const ORB = new THREE.SphereGeometry(0.5, 8, 5)
const ROCK = new THREE.DodecahedronGeometry(0.5, 0)
const CONE = new THREE.ConeGeometry(0.5, 1, 7, 1, true)
const HIP = (() => {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1)
  g.rotateY(Math.PI / 4)
  return g
})()

const m4 = new THREE.Matrix4()
const n3 = new THREE.Matrix3()
const v3 = new THREE.Vector3()
const q = new THREE.Quaternion()
const eul = new THREE.Euler()
const pos = new THREE.Vector3()
const scl = new THREE.Vector3()
const col = new THREE.Color()
const col2 = new THREE.Color()

/** Accumulates static geometry so a whole road segment costs a handful of draw calls. */
class Batch {
  private p: number[] = []
  private n: number[] = []
  private t: number[] = []
  private readonly colored: boolean
  readonly frame = new THREE.Matrix4()

  constructor(colored: boolean) {
    this.colored = colored
  }

  /** Appends `geo` transformed by frame * matrix. `tile` maps UVs in meters. */
  add(geo: THREE.BufferGeometry, color = 0xffffff, tile?: [number, number], under?: number): void {
    const P = geo.getAttribute('position')
    const N = geo.getAttribute('normal')
    const U = geo.getAttribute('uv')
    const index = geo.index
    const full = new THREE.Matrix4().multiplyMatrices(this.frame, m4)
    n3.getNormalMatrix(full)
    col.set(color)
    col2.set(under ?? color)
    const count = index ? index.count : P.count
    for (let i = 0; i < count; i++) {
      const k = index ? index.getX(i) : i
      const lx = P.getX(k)
      const ly = P.getY(k)
      const lz = P.getZ(k)
      v3.set(lx, ly, lz).applyMatrix4(full)
      this.p.push(v3.x, v3.y, v3.z)
      const nx = N.getX(k)
      const ny = N.getY(k)
      v3.set(nx, ny, N.getZ(k)).applyMatrix3(n3).normalize()
      this.n.push(v3.x, v3.y, v3.z)
      if (this.colored) {
        const w = under === undefined ? 1 : THREE.MathUtils.clamp(ly + 0.5, 0, 1)
        this.t.push(col2.r + (col.r - col2.r) * w, col2.g + (col.g - col2.g) * w, col2.b + (col.b - col2.b) * w)
      } else if (tile) {
        if (Math.abs(ny) > 0.5) this.t.push(((lx + 0.5) * scl.x) / tile[0], (lz * scl.z) / (tile[1] || tile[0]), 0)
        else {
          const u = Math.abs(nx) > 0.5 ? lz * scl.z : lx * scl.x
          this.t.push(u / tile[0], tile[1] ? (ly * scl.y) / tile[1] : ly + 0.5, 0)
        }
      } else this.t.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0, 0)
    }
  }

  put(geo: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, color = 0xffffff, ry = 0, rx = 0, rz = 0, under?: number): void {
    place(x, y, z, sx, sy, sz, rx, ry, rz)
    this.add(geo, color, undefined, under)
  }

  slab(x: number, y: number, z: number, sx: number, sy: number, sz: number, tu: number, tv = 0): void {
    place(x, y, z, sx, sy, sz, 0, 0, 0)
    this.add(UNIT_BOX, 0xffffff, [tu, tv])
  }

  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, tiled = false): void {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az)
    const len = dir.length()
    q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, dir.divideScalar(len))
    m4.compose(pos.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, scl.set(w, len, w))
    this.add(UNIT_BOX, 0xffffff, tiled ? [w, w * 3] : undefined)
  }

  /** Raw triangle in frame space, counter-clockwise when seen from the front. */
  tri(a: number[], b: number[], c: number[], colors: THREE.Color[]): void {
    const A = new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(this.frame)
    const B = new THREE.Vector3(b[0], b[1], b[2]).applyMatrix4(this.frame)
    const C = new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(this.frame)
    const N = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize()
    ;[A, B, C].forEach((V, i) => {
      this.p.push(V.x, V.y, V.z)
      this.n.push(N.x, N.y, N.z)
      const k = colors[i]!
      this.t.push(k.r, k.g, k.b)
    })
  }

  build(material: THREE.Material, shadow: 'cast' | 'receive' | null = null): THREE.Mesh | null {
    if (!this.p.length) return null
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    if (this.colored) geo.setAttribute('color', new THREE.Float32BufferAttribute(this.t, 3))
    else geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.t.filter((_, i) => i % 3 !== 2), 2))
    const mesh = new THREE.Mesh(geo, material)
    mesh.castShadow = shadow === 'cast' && !LOW_POWER
    mesh.receiveShadow = shadow === 'receive'
    mesh.matrixAutoUpdate = false
    return mesh
  }
}

function place(x: number, y: number, z: number, sx: number, sy: number, sz: number, rx: number, ry: number, rz: number): void {
  q.setFromEuler(eul.set(rx, ry, rz))
  m4.compose(pos.set(x, y, z), q, scl.set(sx, sy, sz))
}

const RED = 0xa8261c
const RED_DARK = 0x741810
const GOLD = 0xd9a23a
const TEAL = 0x2f6a68
const STONE = 0x8d8a80
const TILE = 0x343a42
const BARK = 0x5b4030

const CANOPIES: Array<[number, number]> = [
  [0x6f9140, 0x2c4a26],
  [0x55803c, 0x243f27],
  [0x86923c, 0x3c5226],
  [0x4c7444, 0x21392c],
]
const AUTUMN: Array<[number, number]> = [
  [0xd9893a, 0x7a3a1c],
  [0xe2b444, 0x8a5e20],
  [0xe8a0a8, 0x9a5a62],
]

/**
 * Dresses Stage 1 and the bridge. Everything is built in a segment-local frame:
 * +Z runs forward and +X points to screen left.
 */
export class Scenery {
  readonly pavement = new THREE.MeshLambertMaterial({ map: bluestoneTexture() })
  readonly asphalt = new THREE.MeshLambertMaterial({ map: asphaltTexture() })
  private readonly wall = new THREE.MeshLambertMaterial({ map: redWallTexture() })
  private readonly roof = new THREE.MeshLambertMaterial({ map: roofTileTexture() })
  private readonly steel = new THREE.MeshStandardMaterial({ map: trussTexture(), roughness: 0.6, metalness: 0.1 })
  private readonly paint = new THREE.MeshLambertMaterial({ vertexColors: true })
  private readonly paintFront = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  private readonly plaques = ['蛇山', '楚天', '黄鹤'].map((t) => new THREE.MeshLambertMaterial({ map: plaqueTexture(t), emissive: 0xffffff, emissiveIntensity: 0.25 }))
  private readonly signs = { L: faceMat(turnSignTexture(false)), R: faceMat(turnSignTexture(true)) }
  private readonly decals = { L: decalMat(turnDecalTexture(false)), R: decalMat(turnDecalTexture(true)) }

  constructor() {
    for (const m of this.plaques) m.emissiveMap = m.map
  }

  hill(g: THREE.Group, seg: Segment, path: Path): void {
    const bridgeAt = bridgeWindow(seg.start).start
    path.ensure(bridgeAt + 60)
    const rng = new Rng(Math.floor(seg.start * 100) + 17)
    const frame = segFrame(seg)
    const [solid, foliage, glow, wall, roof, road] = batches(frame)
    const afterTurn = path.corners.some((c) => c.dist === seg.start)
    // Local X sign of the exit at this segment's end.
    const exit = seg.turn ? (seg.turn === 'L' ? 1 : -1) : 0
    const L = seg.length
    const world = new THREE.Vector3()
    const clear = (x: number, z: number, room: number): boolean => {
      world.set(x, 0, z).applyMatrix4(frame)
      return path.distanceTo(world.x, world.z) >= room
    }

    // Pavement, stretched at the start so the chaser always has ground.
    const z0 = seg.start === 0 ? -30 : afterTurn ? ROAD_HALF : 0
    const z1 = exit ? L + ROAD_HALF : L
    road.slab(0, -0.3, (z0 + z1) / 2, ROAD_HALF * 2, 0.6, z1 - z0, ROAD_HALF * 2, ROAD_HALF * 2)
    solid.put(UNIT_BOX, 0, -0.33, (z0 + z1) / 2, RAIL * 2, 0.6, z1 - z0, 0x6d6a60)

    const railing = (side: number, from: number, to: number): void => {
      if (to - from < 0.5) return
      const x = side * RAIL
      const z = (from + to) / 2
      wall.slab(x, 0.35, z, 0.42, 1.0, to - from, 3.2)
      roof.slab(x, 0.93, z, 0.72, 0.18, to - from, 1.6, 1.6)
      solid.put(UNIT_BOX, x, 1.07, z, 0.2, 0.12, to - from, TILE)
    }
    for (const side of [-1, 1]) {
      const from = afterTurn ? this.railStart(path, seg, side) : z0
      const to = !exit ? L : side === exit ? L - RAIL + 0.2 : L + RAIL
      railing(side, from, to)
    }

    if (seg.turn) {
      const zc = L + RAIL
      // Closes off the approach; the next segment's outer railing continues from its end.
      const xa = -exit * (RAIL + 0.6)
      const xb = exit * (RAIL + 1.5)
      const mid = (xa + xb) / 2
      const span = Math.abs(xb - xa)
      wall.slab(mid, 1.9, zc + 0.6, span, 4.4, 0.6, 8)
      roof.slab(mid, 4.2, zc + 0.6, span + 1, 0.3, 1.6, 1.6, 1.6)
      solid.put(HIP, mid, 4.75, zc + 0.6, span + 1.2, 0.9, 1.7, TILE)
      solid.put(UNIT_BOX, mid, 3.95, zc + 0.6, span + 0.1, 0.25, 0.7, GOLD)
      solid.put(UNIT_BOX, 0, -0.33, L + ROAD_HALF + 0.8, RAIL * 2, 0.6, 2, 0x6d6a60)
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 1.9), this.signs[seg.turn])
      sign.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 2.55, zc + 0.27).premultiply(frame))
      g.add(sign)
      for (const back of [9, 24]) {
        const decal = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), this.decals[seg.turn])
        // Laid flat, canvas top faces +Z and canvas right faces -X (screen right).
        decal.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI)).setPosition(0, 0.03, L - back).premultiply(frame))
        g.add(decal)
      }
      for (const lx of [-4.3, 4.3]) this.lantern(solid, glow, lx, 3.0, zc - 0.1, 1.2)
    }

    // Lantern posts.
    const posts = Math.max(1, Math.round(L / 9))
    for (let i = 0; i < posts; i++) {
      const z = afterTurn ? 9 + (i * (L - 10)) / posts : ((i + 0.5) * L) / posts
      if (exit && z > L - 8) continue
      for (const side of [-1, 1]) {
        const x = side * RAIL
        solid.put(UNIT_BOX, x, 0.1, z, 0.7, 0.6, 0.7, STONE)
        solid.put(CYL, x, 1.7, z, 0.3, 3.2, 0.3, RED)
        solid.put(HIP, x, 3.5, z, 0.75, 0.45, 0.75, TILE)
        solid.put(UNIT_BOX, x - side * 0.45, 3.05, z, 0.95, 0.1, 0.1, RED_DARK)
        this.lantern(solid, glow, x - side * 0.85, 2.62, z, 1)
      }
    }

    const index = path.segs.indexOf(seg)
    let gateZ = -100
    if (!exit && !afterTurn && L > 20 && (index % 3 === 1) && seg.start < bridgeAt - 60) {
      gateZ = L * 0.5
      this.paifang(g, frame, solid, glow, roof, gateZ, this.plaques[Math.floor(index / 3) % this.plaques.length]!)
    }

    // Roadside banks and shrubs.
    const onRoadSide = (side: number, z: number): number => {
      let k = Math.min(1, (seg.start === 0 ? 50 : (afterTurn ? z - 8 : 50)) / 8)
      if (exit && side === exit) k = Math.min(k, (L - 8 - z) / 8)
      if (exit && side !== exit) k = Math.min(k, (L + 2 - z) / 8)
      k = Math.min(k, (bridgeAt - 15 - (seg.start + z)) / 30)
      return Math.max(0, k)
    }
    const bankH = (side: number, off: number, z: number): number => {
      const wz = seg.start + z
      const crest = 0.55 + 0.35 * Math.sin(wz * 0.13 + side) + 0.2 * Math.sin(wz * 0.41)
      const prof = off < 7 ? (off - 5) / 2 : Math.max(0, 1 - (off - 7) / 5)
      return crest * prof * onRoadSide(side, z) - 0.2
    }
    const zs: number[] = []
    for (let z = z0 < 0 ? -20 : 0; z < L; z += 4) zs.push(z)
    zs.push(exit ? L + RAIL : L)
    if (exit) zs.splice(zs.length - 1, 0, L)
    const offs = [5, 7, 9.5, 12]
    const lo = new THREE.Color(0x5d6e36)
    const hi = new THREE.Color(0x8a8c48)
    for (const side of [-1, 1]) {
      for (let i = 0; i < zs.length - 1; i++) {
        for (let j = 0; j < offs.length - 1; j++) {
          const at = (a: number, b: number): number[] => [side * offs[b]!, bankH(side, offs[b]!, zs[a]!), zs[a]!]
          const tint = (pt: number[]): THREE.Color => lo.clone().lerp(hi, THREE.MathUtils.clamp(pt[1]! + 0.15, 0, 1))
          const quad = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]
          if (quad.every((pt) => pt[1]! <= -0.19)) continue
          const [a, b, c, d] = side > 0 ? quad : [quad[0], quad[3], quad[2], quad[1]]
          foliage.tri(a!, c!, b!, [tint(a!), tint(c!), tint(b!)])
          foliage.tri(a!, d!, c!, [tint(a!), tint(d!), tint(c!)])
        }
      }
      for (let z = (z0 < 0 ? -10 : 1); z < L; z += LOW_POWER ? 4 : 2.8) {
        const off = rng.range(5.9, 9)
        if (!clear(side * off, z, 5.6)) continue
        const y = Math.max(-0.15, bankH(side, off, z))
        if (rng.chance(0.15)) {
          foliage.put(ROCK, side * off, y + 0.2, z, 1.3, 0.9, 1.1, 0x9a958a, rng.range(0, 3), 0, 0, 0x55534c)
          continue
        }
        const [top, bottom] = rng.chance(0.2) ? AUTUMN[2]! : rng.pick(CANOPIES)
        const s = rng.range(0.9, 1.7)
        foliage.put(BLOB, side * off, y + s * 0.15, z, s * 1.3, s * 0.9, s * 1.2, top, rng.range(0, 3), 0, 0, bottom)
      }

      // Tree clusters hug the road, inside the corridor the tower travels through.
      for (let z = rng.range(z0 < 0 ? -6 : 1, 5); z < L; z += rng.range(8, 13)) {
        const count = rng.int(2, LOW_POWER ? 2 : 3)
        const off = rng.range(7.6, 10)
        const palette = rng.chance(0.3) ? rng.pick(AUTUMN) : rng.pick(CANOPIES)
        for (let k = 0; k < count; k++) {
          const tz = z + k * 2.4 + rng.range(-0.5, 0.5)
          const tx = side * (off + (k % 2) * 2.2 + rng.range(-0.4, 0.4))
          if (Math.abs(tz - gateZ) < 3 || !clear(tx, tz, 7.3) || seg.start + tz > bridgeAt - 12) continue
          const s = rng.range(0.8, 1.25) * (k === 0 ? 1.1 : 0.9)
          this.tree(solid, foliage, rng, tx, -0.2, tz, s, palette)
        }
      }

      // Low groves fill the meadow; they stay short so the tower remains in view.
      for (let z = rng.range(0, 8); z < L; z += rng.range(10, 18)) {
        const cx = side * rng.range(18, 44)
        if (!clear(cx, z, 16) || seg.start + z > bridgeAt - 60) continue
        const pal = rng.chance(0.25) ? rng.pick(AUTUMN) : rng.pick(CANOPIES)
        if (rng.chance(0.5)) foliage.put(BLOB, cx, -0.8, z, 14, 3.6, 16, 0x7c8444, 0, 0, 0, 0x5c6a38)
        for (let k = 0; k < (LOW_POWER ? 2 : 4); k++) {
          const w = rng.range(2, 3.6)
          foliage.put(ROCK, cx + rng.range(-4, 4), w * 0.25, z + rng.range(-5, 5), w, w * 0.95, w, pal[0], k, 0, 0, pal[1])
        }
      }

      // Rolling hills stand beyond the tower's path and are skipped wherever they would crowd another stretch of road.
      for (let z = 0; z < L; z += 16) {
        const dz = z + rng.range(0, 10)
        const r = rng.range(16, 28)
        const off = rng.range(62, 80) + r * 0.3
        const x = side * off
        if (seg.start + dz > bridgeAt - 110 || !clear(x, dz, 48 + r * 0.8)) continue
        const h = rng.range(16, 34)
        const [top, bottom] = [rng.pick([0x7d8a4a, 0x6a7f48, 0x8c8450]), 0x34492f]
        foliage.put(BLOB, x, -h * 0.12, dz, r * 2, h, r * 2.2, top, 0, 0, 0, bottom)
        for (let k = 0; k < (LOW_POWER ? 4 : 8); k++) {
          const a = rng.range(-1.2, 1.2)
          const e = rng.range(0.25, 1.3)
          const px = x - side * Math.cos(e) * Math.cos(a) * r * 0.95
          const pz = dz + Math.cos(e) * Math.sin(a) * r
          const py = -h * 0.12 + Math.sin(e) * h * 0.48
          const s = rng.range(4, 7)
          foliage.put(ROCK, px, py + s * 0.2, pz, s, s * 1.1, s, rng.pick([0x5f7f3c, 0x4d6e3a, 0xb98638]), a, 0, 0, 0x2a3f28)
        }
      }
    }
    // Mound beyond the corner so the approach never ends in empty ground.
    if (exit) {
      for (let i = 0; i < 7; i++) {
        const x = rng.range(-16, 14) * -exit
        const z = L + rng.range(10, 18)
        if (!clear(x, z, 9)) continue
        this.tree(solid, foliage, rng, x, -0.2, z, rng.range(1.3, 2.0), rng.chance(0.3) ? rng.pick(AUTUMN) : rng.pick(CANOPIES))
      }
      const mx = -exit * 8
      if (clear(mx, L + 30, 22)) foliage.put(BLOB, mx, -2, L + 30, 36, 12, 22, 0x7f8a48, 0, 0, 0, 0x3a502e)
    }
    // Foundations: a stone embankment under the road for the last stretch, where the ground meets the river.
    if (seg.start + L > bridgeAt - 80) solid.put(UNIT_BOX, 0, -5, L / 2, ROAD_HALF * 2 + 0.6, 9, L, 0x7a7468, 0, 0, 0, 0x4a463e)

    addAll(g, [road.build(this.pavement, 'receive'), solid.build(this.paint, 'cast'), foliage.build(this.paintFront), glow.build(this.glow), wall.build(this.wall), roof.build(this.roof)])
  }

  /** Where a railing may begin after a corner. */
  private railStart(path: Path, seg: Segment, side: number): number {
    const corner = path.corners.find((c) => c.dist === seg.start)!
    // After a left turn the inside of the bend is again on local +X.
    const inside = corner.dir === 'L' ? 1 : -1
    return side === inside ? RAIL - 0.2 : RAIL + 1.5
  }

  private lantern(solid: Batch, glow: Batch, x: number, y: number, z: number, s: number): void {
    glow.put(ORB, x, y, z, 0.46 * s, 0.56 * s, 0.46 * s, 0xc02818, 0, 0, 0, 0xf06a2a)
    solid.put(CYL_SOLID, x, y + 0.28 * s, z, 0.22 * s, 0.07 * s, 0.22 * s, GOLD)
    solid.put(CYL, x, y - 0.38 * s, z, 0.06 * s, 0.24 * s, 0.06 * s, GOLD)
  }

  private tree(solid: Batch, foliage: Batch, rng: Rng, x: number, y: number, z: number, s: number, [top, bottom]: [number, number]): void {
    solid.put(CYL, x, y + 1.3 * s, z, 0.34 * s, 2.8 * s, 0.34 * s, BARK)
    if (rng.chance(0.2)) {
      for (let i = 0; i < 3; i++) {
        const w = (2.8 - i * 0.7) * s
        foliage.put(CONE, x, y + (2.6 + i * 1.1) * s, z, w, 2.2 * s, w, 0x4f7a48, i, 0, 0, 0x1f3a2a)
      }
      return
    }
    foliage.put(BLOB, x, y + 3.3 * s, z, 2.6 * s, 2.3 * s, 2.6 * s, top, rng.range(0, 3), 0, 0, bottom)
    foliage.put(BLOB, x + 0.9 * s, y + 2.8 * s, z + 0.4 * s, 1.8 * s, 1.5 * s, 1.8 * s, top, rng.range(0, 3), 0, 0, bottom)
    if (!LOW_POWER) foliage.put(BLOB, x - 0.6 * s, y + 4.1 * s, z - 0.5 * s, 1.8 * s, 1.6 * s, 1.8 * s, top, rng.range(0, 3), 0, 0, bottom)
  }

  private paifang(g: THREE.Group, frame: THREE.Matrix4, solid: Batch, glow: Batch, roof: Batch, z: number, plaque: THREE.Material): void {
    const top = 6.4
    for (const side of [-1, 1]) {
      const x = side * 5.3
      solid.put(UNIT_BOX, x, 0.35, z, 1.1, 1.1, 1.5, STONE)
      solid.put(CYL, x, top / 2 + 0.3, z, 0.6, top + 0.6, 0.6, RED)
      solid.put(UNIT_BOX, x + side * 0.9, 5.4, z, 2.2, 0.4, 0.4, TEAL)
      this.eave(solid, roof, x + side * 0.6, 5.75, z, 3.4)
      this.lantern(solid, glow, side * 2.6, 5.35, z, 1.1)
    }
    solid.put(UNIT_BOX, 0, 5.95, z, 11.2, 0.4, 0.5, RED)
    solid.put(UNIT_BOX, 0, 6.2, z, 11.2, 0.1, 0.56, GOLD)
    solid.put(UNIT_BOX, 0, 6.75, z, 10.6, 1.0, 0.4, TEAL)
    for (let x = -4.8; x <= 4.9; x += 0.8) solid.put(UNIT_BOX, x, 6.75, z, 0.22, 1.0, 0.46, GOLD)
    solid.put(UNIT_BOX, 0, 7.4, z, 11.8, 0.35, 0.6, RED_DARK)
    this.eave(solid, roof, 0, 7.7, z, 13)
    solid.put(UNIT_BOX, 0, 9.0, z, 5, 1.4, 0.6, RED)
    this.eave(solid, roof, 0, 9.75, z, 6.4)
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), plaque)
    board.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 6.72, z - 0.3).premultiply(frame))
    g.add(board)
  }

  private eave(solid: Batch, roof: Batch, x: number, y: number, z: number, w: number): void {
    roof.slab(x, y, z, w, 0.25, 2.0, 1.6, 1.6)
    solid.put(HIP, x, y + 0.6, z, w * 0.98, 1.1, 1.9, TILE)
    solid.put(UNIT_BOX, x, y + 0.75, z, w * 0.55, 0.2, 0.3, 0x23272c)
    for (const s of [-1, 1]) solid.put(UNIT_BOX, x + (s * w) / 2, y + 0.2, z, 0.9, 0.2, 1.6, TILE, 0, 0, s * 0.45)
  }

  bridge(g: THREE.Group, seg: Segment): void {
    const frame = segFrame(seg)
    const [solid, , glow, , , road] = batches(frame)
    const steel = new Batch(false)
    steel.frame.copy(frame)
    const L = seg.length
    const bays = Math.max(1, Math.round(L / 8))
    const bay = L / bays
    const H = 7.4
    const X = 5.3
    road.slab(0, -0.25, L / 2, ROAD_HALF * 2, 0.5, L, ROAD_HALF * 2, 10)
    // Girder and lower railway deck.
    solid.put(UNIT_BOX, 0, -0.75, L / 2, 11.4, 1.3, L, 0x59626c)
    solid.put(UNIT_BOX, 0, -3.4, L / 2, 11, 0.5, L, 0x4a525c)
    for (const side of [-1, 1]) {
      const x = side * X
      solid.put(UNIT_BOX, side * 4.75, 0.05, L / 2, 0.9, 0.3, L, 0xa9a598)
      steel.slab(x, H, L / 2, 0.55, 0.6, L, 0.6, 2.2)
      steel.slab(x, 0.15, L / 2, 0.5, 0.5, L, 0.5, 2.2)
      solid.put(UNIT_BOX, side * 4.45, 1.15, L / 2, 0.14, 0.14, L, 0xd8d4c8)
      solid.put(UNIT_BOX, side * 4.45, 0.35, L / 2, 0.16, 0.2, L, 0xc4c0b4)
      for (let z = 0.4; z < L; z += LOW_POWER ? 1.6 : 0.8) solid.put(UNIT_BOX, side * 4.45, 0.75, z, 0.12, 0.7, 0.3, 0xcfcbbf)
      steel.beam(x, -1.4, 0, x, -1.4, L, 0.4, true)
      for (let i = 0; i < bays; i++) {
        const a = i * bay
        const b = a + bay
        const c = a + bay / 2
        steel.beam(x, 0, a, x, H, a, 0.42, true)
        steel.beam(x, 0.2, a, x, H / 2, c, 0.3, true)
        steel.beam(x, H / 2, c, x, H, b, 0.3, true)
        steel.beam(x, H, a, x, H / 2, c, 0.26, true)
        steel.beam(x, H / 2, c, x, 0.2, b, 0.26, true)
        steel.beam(x, H / 2, a, x, H / 2, b, 0.2, true)
        // Gusset plates.
        for (const [yy, zz] of [[0.35, a], [H - 0.3, a], [H / 2, c]] as const) solid.put(UNIT_BOX, x, yy, zz, 0.6, 0.9, 0.9, 0x5d6874)
        steel.beam(x, -1.4, a, x, -3.3, b, 0.25)
        steel.beam(x, -3.3, a, x, -1.4, b, 0.25)
        // Lamp on the railing.
        solid.put(CYL, side * 4.75, 1.9, c, 0.14, 3.6, 0.14, 0x3c4650)
        glow.put(ORB, side * 4.75, 3.85, c, 0.45, 0.5, 0.45, 0xffe2a8)
      }
    }
    for (let i = 0; i < bays; i++) {
      const a = i * bay
      steel.beam(-X, H, a, X, H, a, 0.4, true)
      if (i % 2 === 0) {
        steel.beam(-X, H - 1.1, a, X, H - 1.1, a, 0.2, true)
        for (let k = -4; k < 4; k += 2) steel.beam(k, k % 4 ? H : H - 1.1, a, k + 2, k % 4 ? H - 1.1 : H, a, 0.14)
      }
      for (const side of [-1, 1]) steel.beam(side * X, H - 2.4, a, side * (X - 1.5), H - 1.1, a, 0.2)
      steel.beam(-X, H + 0.1, a, X, H + 0.1, a + bay, 0.16)
      steel.beam(X, H + 0.1, a, -X, H + 0.1, a + bay, 0.16)
    }
    if (L > 16) solid.put(UNIT_BOX, 0, -7, L / 2, 10, 7.5, 4, 0x9c978c, 0, 0, 0, 0x5e5a52)
    addAll(g, [road.build(this.asphalt, 'receive'), solid.build(this.paint), steel.build(this.steel, 'cast'), glow.build(this.glow)])
  }
}

function segFrame(seg: Segment): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(headingYaw(seg.heading)).setPosition(seg.ox, 0, seg.oz)
}

function batches(frame: THREE.Matrix4): [Batch, Batch, Batch, Batch, Batch, Batch] {
  const list = [new Batch(true), new Batch(true), new Batch(true), new Batch(false), new Batch(false), new Batch(false)]
  for (const b of list) b.frame.copy(frame)
  return list as [Batch, Batch, Batch, Batch, Batch, Batch]
}

function addAll(g: THREE.Group, meshes: Array<THREE.Mesh | null>): void {
  for (const m of meshes) if (m) g.add(m)
}

function faceMat(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map, toneMapped: false })
}

function decalMat(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false, opacity: 0.85 })
}
