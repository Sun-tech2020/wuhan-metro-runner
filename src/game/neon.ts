import * as THREE from 'three'
import { headingYaw, type Segment } from './path.ts'
import { LOW_POWER } from './scenery.ts'

const DIR = `${import.meta.env.BASE_URL}assets/scene-v2/`

export const NIGHT = {
  zenith: 0x170d33,
  mid: 0x46185c,
  horizon: 0xe85c74,
  glow: 0xff9e5e,
  fog: 0x241445,
  bridgeFog: 0x1b123a,
  hemiSky: 0xb884ff,
  hemiGround: 0x241b3b,
  sun: 0xffd7a8,
  window: 0xffd65e,
  lantern: 0xffb15a,
  bunting: [0xff3b6b, 0xffca3a, 0x00e5ff, 0x6bff5e, 0xb56bff],
} as const

export interface NeonPack {
  hubuxiang: THREE.MeshBasicMaterial
  jianghanlu: THREE.MeshBasicMaterial
  reganmian: THREE.MeshBasicMaterial
}

const UNIT = new THREE.BoxGeometry(1, 1, 1)
const dummy = new THREE.Object3D()
const flagMats = NIGHT.bunting.map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }))
const shopMat = new THREE.MeshStandardMaterial({ color: 0x8a4a52, roughness: 0.72, emissive: 0x3a1820, emissiveIntensity: 0.28 })
const shopRoof = new THREE.MeshStandardMaterial({ color: 0x5a2a38, metalness: 0.28, roughness: 0.46 })
const shopTrim = new THREE.MeshStandardMaterial({ color: 0xc46a4a, roughness: 0.55 })
const awningMat = new THREE.MeshStandardMaterial({ color: 0xc4334a, roughness: 0.5 })
const windowMat = new THREE.MeshBasicMaterial({ color: NIGHT.window, toneMapped: false })
const storeMat = new THREE.MeshBasicMaterial({ color: 0xffc56a, toneMapped: false })
const trimGlow = new THREE.MeshBasicMaterial({ color: 0xff6ad5, toneMapped: false })
const lanternMat = new THREE.MeshBasicMaterial({ color: NIGHT.lantern, toneMapped: false })
const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2430, roughness: 0.55 })
const gantryMat = new THREE.MeshStandardMaterial({ color: 0x4a2030, roughness: 0.5 })
const stripMat = new THREE.MeshBasicMaterial({ color: 0xffd7a0, toneMapped: false })

class BoxBatch {
  private readonly p: number[] = []
  private readonly n: number[] = []
  put(x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    const geo = UNIT.clone()
    geo.applyMatrix4(dummy.matrix)
    const P = geo.getAttribute('position')
    const N = geo.getAttribute('normal')
    const index = geo.index
    const count = index ? index.count : P.count
    for (let i = 0; i < count; i++) {
      const k = index ? index.getX(i) : i
      this.p.push(P.getX(k), P.getY(k), P.getZ(k))
      this.n.push(N.getX(k), N.getY(k), N.getZ(k))
    }
    geo.dispose()
  }
  mesh(material: THREE.Material): THREE.Mesh | null {
    if (!this.p.length) return null
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    const mesh = new THREE.Mesh(geo, material)
    mesh.receiveShadow = true
    return mesh
  }
}

function loadTexture(file: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      `${DIR}${file}`,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 4
        tex.needsUpdate = true
        resolve(tex)
      },
      undefined,
      reject,
    )
  })
}

function signMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  // FrontSide only: the chase camera must see the textured front, never the mirrored back.
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.FrontSide, toneMapped: false })
}

function fallback(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.94, side: THREE.DoubleSide, toneMapped: false })
}

/** Loads the outdoor Wuhan neon boards. A missing file keeps a readable colored fallback. */
export async function loadNeonPack(): Promise<NeonPack> {
  const pack: NeonPack = {
    hubuxiang: fallback(0xffbe3b),
    jianghanlu: fallback(0xff2e93),
    reganmian: fallback(0xffbe3b),
  }
  const files = [
    ['hubuxiang', 'sign_hubuxiang.png'],
    ['jianghanlu', 'sign_jianghanlu.png'],
    ['reganmian', 'sign_reganmian_24h.png'],
  ] as const
  for (const [key, file] of files) {
    try {
      pack[key] = signMaterial(await loadTexture(file))
    } catch (err) {
      console.warn(`Neon sign ${file} unavailable.`, err)
    }
  }
  return pack
}

function board(mat: THREE.Material, width: number, height: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat)
  mesh.renderOrder = 2
  return mesh
}

function frameOf(seg: Segment): THREE.Group {
  const local = new THREE.Group()
  local.applyMatrix4(new THREE.Matrix4().makeRotationY(headingYaw(seg.heading)).setPosition(seg.ox, 0, seg.oz))
  return local
}

/** Shopfronts, lanterns, bunting and neon boards for 户部巷 / 江汉路. */
export function dressStreet(g: THREE.Group, seg: Segment, pack: NeonPack | null): void {
  const local = frameOf(seg)
  g.add(local)
  const shops = new BoxBatch()
  const roofs = new BoxBatch()
  const trim = new BoxBatch()
  const awnings = new BoxBatch()
  const windows = new BoxBatch()
  const stores = new BoxBatch()
  const glow = new BoxBatch()
  const poles = new BoxBatch()
  const lanterns = new BoxBatch()
  const gantry = new BoxBatch()
  const flags: THREE.Mesh[] = []
  const step = LOW_POWER ? 12 : 8
  let i = 0
  for (const side of [-1, 1]) {
    for (let z = 3; z < seg.length - 2; z += step) {
      const h = 5.6 + ((i * 3) % 4)
      const depth = step - 0.35
      const setback = (i % 3) * 0.35
      const cx = side * (11.9 + setback)
      const face = side * (10.15 + setback)
      shops.put(cx, h / 2 - 0.35, z, 3.5, h, depth)
      roofs.put(cx, h - 0.2, z, 3.85, 0.24, depth + 0.2)
      trim.put(cx, 0.18, z, 3.7, 0.36, depth)
      // Track-facing windows, storefronts and awnings so the wall reads as a shop row.
      stores.put(face - side * 0.08, 0.85, z, 0.1, 1.15, depth * 0.62)
      awnings.put(face - side * 0.55, 1.55, z, 1.05, 0.1, depth * 0.72)
      glow.put(face - side * 0.08, h - 0.55, z, 0.08, 0.08, depth * 0.9)
      const cols = LOW_POWER ? 2 : 3
      const rows = Math.max(2, Math.floor((h - 2.4) / 1.15))
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const wz = z + (col - (cols - 1) / 2) * 1.35
          windows.put(face - side * 0.08, 2.35 + row * 1.15, wz, 0.1, 0.62, 0.7)
        }
      }
      // Near end faces the chase camera, so dress that wall too.
      const endZ = z - depth / 2 - 0.04
      for (let row = 0; row < rows; row++) {
        windows.put(cx - side * 0.7, 2.35 + row * 1.15, endZ, 0.62, 0.58, 0.08)
        windows.put(cx + side * 0.7, 2.35 + row * 1.15, endZ, 0.62, 0.58, 0.08)
      }
      // A shorter rear block gives the street a second layer of depth.
      const rearH = 3.8 + (i % 3)
      shops.put(side * (16.4 + setback), rearH / 2 - 0.2, z + 1.2, 3.2, rearH, depth * 0.8)
      roofs.put(side * (16.4 + setback), rearH - 0.05, z + 1.2, 3.5, 0.2, depth * 0.86)
      windows.put(side * (14.75 + setback), 2.1, z + 1.2, 0.08, 0.7, 1.1)
      poles.put(side * 6.55, 2.15, z, 0.12, 4.3, 0.12)
      lanterns.put(side * 6.55, 4.35, z, 0.42, 0.55, 0.42)
      if (pack) {
        const keys = [pack.hubuxiang, pack.jianghanlu, pack.reganmian] as const
        const mat = keys[(i + (side > 0 ? 1 : 0)) % keys.length]!
        const vertical = mat !== pack.jianghanlu
        const sign = board(mat, vertical ? 1.7 : 3.5, vertical ? 3.3 : 1.75)
        sign.position.set(side * 5.85, vertical ? 3.35 : 4.15, z)
        // Plane front is +Z. Yaw PI turns that front toward the chase camera (-Z).
        sign.rotation.y = Math.PI + (side > 0 ? 0.22 : -0.22)
        local.add(sign)
      }
      i++
    }
  }
  const gantryStep = LOW_POWER ? 18 : 14
  for (let z = 6; z < seg.length - 2; z += gantryStep) {
    // Leave the Hubu arch opening clear; a gantry here hangs bunting through the gate.
    if (Math.abs(z - 22) < 16) continue
    const top = 5.7
    gantry.put(-4.85, top / 2, z, 0.22, top, 0.22)
    gantry.put(4.85, top / 2, z, 0.22, top, 0.22)
    gantry.put(0, top, z, 10, 0.22, 0.28)
    lanterns.put(0, top - 0.55, z, 0.5, 0.62, 0.5)
    for (const x of [-3.2, -1.7, 1.7, 3.2]) {
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.72), flagMats[Math.abs(Math.round(x * 2)) % flagMats.length]!)
      flag.position.set(x, top - 0.62, z + 0.06)
      flags.push(flag)
    }
  }
  for (const mesh of [
    shops.mesh(shopMat),
    roofs.mesh(shopRoof),
    trim.mesh(shopTrim),
    awnings.mesh(awningMat),
    windows.mesh(windowMat),
    stores.mesh(storeMat),
    glow.mesh(trimGlow),
    poles.mesh(poleMat),
    lanterns.mesh(lanternMat),
    gantry.mesh(gantryMat),
  ]) {
    if (mesh) local.add(mesh)
  }
  for (const flag of flags) local.add(flag)
}

/** Warm light strips and a pair of neon boards on the night bridge. */
export function dressBridgeNight(g: THREE.Group, seg: Segment, pack: NeonPack | null): void {
  const local = frameOf(seg)
  g.add(local)
  const strips = new BoxBatch()
  const poles = new BoxBatch()
  for (const side of [-1, 1]) {
    strips.put(side * 4.35, 0.42, seg.length / 2, 0.08, 0.06, seg.length)
    if (!pack) continue
    for (let z = 8; z < seg.length - 4; z += 16) {
      const mat = z % 32 < 16 ? pack.reganmian : pack.hubuxiang
      const sign = board(mat, 1.45, 2.85)
      sign.position.set(side * 4.35, 3.35, z)
      // Front face toward the chase camera so 24H / 户部巷 read forward.
      sign.rotation.y = Math.PI + (side > 0 ? 0.18 : -0.18)
      local.add(sign)
      poles.put(side * 5.28, 2.2, z, 0.1, 4.4, 0.1)
    }
  }
  const stripMesh = strips.mesh(stripMat)
  const poleMesh = poles.mesh(poleMat)
  if (stripMesh) local.add(stripMesh)
  if (poleMesh) local.add(poleMesh)
}
