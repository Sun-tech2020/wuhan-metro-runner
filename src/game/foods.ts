import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { cycleLocal, stageAt } from './path.ts'

export type FoodKind = 'noodles' | 'mianwo' | 'doupi' | 'crayfish'
export const FOOD_KINDS: FoodKind[] = ['noodles', 'mianwo', 'doupi', 'crayfish']

const FOOD_FILES: Record<FoodKind | 'chopsticks', string[]> = {
  noodles: ['hot_dry_noodles.glb', 'reganmian.glb'],
  mianwo: ['mianwo.glb'],
  doupi: ['doupi.glb'],
  crayfish: ['crayfish.glb'],
  chopsticks: ['chopsticks.glb'],
}

const FOOD_DIR = `${import.meta.env.BASE_URL}models/foods/`
const MAX_INSTANCES = 192
/** Shared collectible scale: readable in the chase camera, still inside one lane. */
const FOOD_SIZE: Record<FoodKind, number> = {
  noodles: 0.84,
  mianwo: 1.18,
  doupi: 1.05,
  crayfish: 0.78,
}

const FOOD_TINT: Record<FoodKind, number> = {
  noodles: 0xffffff,
  mianwo: 0xffc14d,
  doupi: 0xffe7a0,
  crayfish: 0xffffff,
}

export interface FoodAsset {
  geometry: THREE.BufferGeometry
  material: THREE.Material
}

export interface FoodPack {
  foods: Partial<Record<FoodKind, FoodAsset | null>>
  chopsticks: FoodAsset | null
}

const dummy = new THREE.Object3D()

/** Segment-themed collectible: 热干面 / 面窝 on 蛇山, 豆皮 on 户部巷, 小龙虾 on the bridge. */
export function foodForDistance(dist: number, _salt: number): FoodKind {
  const stage = stageAt(dist)
  if (stage === 'bridge') return 'crayfish'
  if (stage === 'street') return 'doupi'
  return cycleLocal(dist) < 220 ? 'noodles' : 'mianwo'
}

export function makeProceduralFood(kind: FoodKind): FoodAsset {
  if (kind === 'noodles') {
    const bowl = new THREE.CylinderGeometry(0.28, 0.2, 0.2, 12)
    bowl.translate(0, 0.1, 0)
    const food = new THREE.SphereGeometry(0.22, 8, 6)
    food.scale(1, 0.45, 1)
    food.translate(0, 0.22, 0)
    const geometry = mergeGeometries([bowl, food], false) ?? bowl
    return {
      geometry,
      material: new THREE.MeshStandardMaterial({ color: 0xffe08a, roughness: 0.45, emissive: 0x5a3a00, emissiveIntensity: 0.25 }),
    }
  }
  if (kind === 'mianwo') {
    const geometry = new THREE.TorusGeometry(0.22, 0.09, 8, 16)
    geometry.rotateX(Math.PI / 2)
    geometry.translate(0, 0.1, 0)
    return {
      geometry,
      material: new THREE.MeshStandardMaterial({ color: 0xd4892a, roughness: 0.5, emissive: 0x4a2800, emissiveIntensity: 0.22 }),
    }
  }
  if (kind === 'doupi') {
    const geometry = new THREE.BoxGeometry(0.5, 0.12, 0.36)
    geometry.translate(0, 0.08, 0)
    return {
      geometry,
      material: new THREE.MeshStandardMaterial({ color: 0xf2d48a, roughness: 0.48, emissive: 0x4a3810, emissiveIntensity: 0.28 }),
    }
  }
  const body = new THREE.SphereGeometry(0.16, 8, 6)
  body.scale(1.6, 0.7, 0.8)
  body.translate(0, 0.14, 0)
  const claw = new THREE.SphereGeometry(0.08, 6, 5)
  claw.translate(0.22, 0.16, 0.12)
  const geometry = mergeGeometries([body, claw], false) ?? body
  return {
    geometry,
    material: new THREE.MeshStandardMaterial({ color: 0xe23b2a, roughness: 0.4, emissive: 0x5a1008, emissiveIntensity: 0.3 }),
  }
}

export function makeProceduralChopsticks(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0xf0c27a, roughness: 0.32, metalness: 0.04, emissive: 0x8a4e16, emissiveIntensity: 0.42 })
  const tip = new THREE.MeshStandardMaterial({ color: 0xe23b2a, roughness: 0.3, emissive: 0x7a140c, emissiveIntensity: 0.5 })
  for (const side of [-1, 1]) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.15, 10), mat)
    stick.position.set(side * 0.16, 1.35, 0.15)
    stick.rotation.x = -0.55
    stick.rotation.z = side * 0.18
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10), tip)
    band.position.set(side * 0.22, 2.55, -0.55)
    band.rotation.x = -0.55
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 10), tip)
    grip.position.set(side * 0.12, 0.28, 0.95)
    grip.rotation.x = -0.55
    g.add(stick, band, grip)
  }
  return g
}

function prepareGeometry(src: THREE.BufferGeometry, target = 0.7): THREE.BufferGeometry {
  const geo = src.clone()
  geo.computeBoundingBox()
  const box = geo.boundingBox
  if (!box || box.isEmpty()) return geo
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const maxDim = Math.max(size.x, size.y, size.z, 0.001)
  const s = target / maxDim
  geo.translate(-center.x, -box.min.y, -center.z)
  geo.scale(s, s, s)
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  return geo
}

function paintFoodMaterial(material: THREE.Material, kind?: FoodKind): void {
  if (!(material instanceof THREE.MeshStandardMaterial)) return
  if (material.map) material.map.colorSpace = THREE.SRGBColorSpace
  // Hill GLB atlases are mostly pale gray, so 面窝 and 豆皮 keep the mesh and use a readable food color.
  if (kind === 'mianwo' || kind === 'doupi') {
    material.map = null
    material.emissiveMap = null
    material.color = new THREE.Color(kind === 'mianwo' ? 0xf0a020 : 0xf3d56a)
    material.emissive = new THREE.Color(kind === 'mianwo' ? 0xa85a08 : 0x8a6a18)
    material.emissiveIntensity = 0.55
  } else if (material.map) {
    material.emissiveMap = material.map
    material.emissive = new THREE.Color(0xffffff)
    material.emissiveIntensity = 0.42
    material.color = new THREE.Color(0xffffff)
  }
  material.side = THREE.DoubleSide
  material.metalness = Math.min(material.metalness, 0.18)
  material.roughness = Math.max(0.38, material.roughness)
}

function extractAsset(gltf: GLTF, target = 0.7, kind?: FoodKind): FoodAsset | null {
  const geos: THREE.BufferGeometry[] = []
  let material: THREE.Material | null = null
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.geometry) return
    const geo = o.geometry.clone()
    geo.applyMatrix4(o.matrixWorld)
    geos.push(geo)
    if (!material) {
      const src = Array.isArray(o.material) ? o.material[0] : o.material
      if (src) {
        material = src.clone()
        if (material) paintFoodMaterial(material, kind)
      }
    }
  })
  if (!geos.length) return null
  const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false)
  if (!merged) return null
  return {
    geometry: prepareGeometry(merged, target),
    material:
      material ??
      new THREE.MeshStandardMaterial({ color: kind ? FOOD_TINT[kind] : 0xffe08a, roughness: 0.45, metalness: 0.08 }),
  }
}

async function loadOne(files: string[], target: number, kind?: FoodKind): Promise<FoodAsset | null> {
  const loader = new GLTFLoader()
  for (const file of files) {
    const url = `${FOOD_DIR}${file}`
    try {
      const res = await fetch(url)
      if (!res.ok) continue
      const data = await res.arrayBuffer()
      const gltf = await loader.parseAsync(data, THREE.LoaderUtils.extractUrlBase(url))
      const asset = extractAsset(gltf, target, kind)
      if (asset) return asset
    } catch (err) {
      console.warn(`Food model ${file} unavailable, using fallback.`, err)
    }
  }
  return null
}

/** Loads food GLBs in the background. Missing files resolve to `null` and never reject. */
export async function loadFoodPack(): Promise<FoodPack> {
  const foods: FoodPack['foods'] = {}
  const jobs = FOOD_KINDS.map(async (kind) => {
    foods[kind] = await loadOne(FOOD_FILES[kind], FOOD_SIZE[kind], kind)
  })
  const chop = loadOne(FOOD_FILES.chopsticks, 1.15)
  await Promise.all(jobs)
  return { foods, chopsticks: await chop }
}

export interface FoodDraw {
  kind: FoodKind
  x: number
  y: number
  z: number
  yaw: number
  spin: number
}

/** One InstancedMesh per food so a full track of collectibles stays a handful of draw calls. */
export class FoodField {
  readonly root = new THREE.Group()
  private readonly meshes = {} as Record<FoodKind, THREE.InstancedMesh>
  loaded: Record<FoodKind, 'fallback' | 'glb'> = { noodles: 'fallback', mianwo: 'fallback', doupi: 'fallback', crayfish: 'fallback' }

  constructor() {
    for (const kind of FOOD_KINDS) {
      const fallback = makeProceduralFood(kind)
      paintFoodMaterial(fallback.material, kind)
      this.rebuild(kind, { geometry: prepareGeometry(fallback.geometry, FOOD_SIZE[kind]), material: fallback.material })
    }
  }

  applyPack(pack: FoodPack): void {
    for (const kind of FOOD_KINDS) {
      const asset = pack.foods[kind]
      if (!asset) continue
      this.rebuild(kind, asset)
      this.loaded[kind] = 'glb'
    }
  }

  sync(items: FoodDraw[]): void {
    const counts: Record<FoodKind, number> = { noodles: 0, mianwo: 0, doupi: 0, crayfish: 0 }
    for (const item of items) {
      const mesh = this.meshes[item.kind]
      const i = counts[item.kind]
      if (i >= MAX_INSTANCES) continue
      dummy.position.set(item.x, item.y, item.z)
      // Flat hill foods must keep their broad face toward the chase camera.
      if (item.kind === 'mianwo') dummy.rotation.set(0.12, item.yaw, 0)
      else if (item.kind === 'doupi') dummy.rotation.set(-0.22, item.yaw, 0)
      else dummy.rotation.set(0.1, item.yaw + item.spin * 0.45, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      counts[item.kind] = i + 1
    }
    for (const kind of FOOD_KINDS) {
      const mesh = this.meshes[kind]
      mesh.count = counts[kind]
      mesh.instanceMatrix.needsUpdate = true
      mesh.visible = counts[kind] > 0
    }
  }

  reset(): void {
    this.sync([])
  }

  private rebuild(kind: FoodKind, asset: FoodAsset): void {
    const prev = this.meshes[kind]
    if (prev) {
      this.root.remove(prev)
      prev.geometry.dispose()
    }
    const mesh = new THREE.InstancedMesh(asset.geometry, asset.material, MAX_INSTANCES)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.count = 0
    this.meshes[kind] = mesh
    this.root.add(mesh)
  }
}

/** Dual chopsticks that hover beside the runner while 「大筷子夹菜」 is active. */
export class ChopstickRig {
  readonly root = new THREE.Group()
  status: 'fallback' | 'glb' = 'fallback'
  private left = new THREE.Group()
  private right = new THREE.Group()

  constructor() {
    this.mount(makeProceduralChopsticks(), makeProceduralChopsticks())
    this.root.visible = false
  }

  applyAsset(asset: FoodAsset | null): void {
    if (!asset) return
    // The GLB pair reads as a loop from the chase camera, so the runner keeps dual sticks.
    this.status = 'glb'
  }

  update(x: number, y: number, z: number, yaw: number, t: number, active: boolean): void {
    this.root.visible = active
    if (!active) return
    const open = 0.18 + Math.sin(t * 9) * 0.05
    this.root.position.set(x, y + 0.05, z)
    this.root.rotation.y = yaw
    this.left.position.set(-1.05 - open, 0.15, 0.35)
    this.right.position.set(1.05 + open, 0.15, 0.35)
    this.left.rotation.set(0.08, 0.22, 0.28)
    this.right.rotation.set(0.08, -0.22, -0.28)
    this.left.scale.setScalar(1.35)
    this.right.scale.setScalar(1.35)
  }

  private mount(a: THREE.Object3D, b: THREE.Object3D): void {
    this.root.clear()
    this.left = new THREE.Group()
    this.right = new THREE.Group()
    this.left.add(a)
    this.right.add(b)
    this.root.add(this.left, this.right)
  }
}
