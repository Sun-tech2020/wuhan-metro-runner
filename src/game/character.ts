import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { START_SPEED } from './constants.ts'

export const RUNNER_MODEL_URL = `${import.meta.env.BASE_URL}models/characters/wuhan_runner.glb`
export const CHASER_MODEL_URL = `${import.meta.env.BASE_URL}models/characters/wuhan_chaser.glb`
const RUN_CLIP = 'Running'
/** Direction along local Z the exported model faces; its front is glTF +Z. */
const MODEL_FORWARD_YAW = 0
/** The player group is rotated so its local +Z points down the track, away from the camera. */
const PLAYER_FORWARD_YAW = 0
const MODEL_SCALE = 1.1
const HIP_HEIGHT = 0.85 * MODEL_SCALE

const MAX_ROLL = 0.26
const JUMP_PITCH = 0.16
const SLIDE_PITCH = 1.0
/** Phase of the run cycle where both legs are under the hips, used as the slide base pose. */
const SLIDE_PHASE = 0.43
const BASE_TIME_SCALE = 1.1
/** Covers the player's lean into lane changes and the reaching limbs of jumps and slides. */
const PLAYER_CLEARANCE = 0.22
const ENVELOPE_BANDS = 6

export interface CharacterOptions {
  /** GLB with the same rig, facing and `Running` clip conventions as the player model. */
  url?: string
  /** Fraction of the run cycle to start at, so two characters do not move in lockstep. */
  phase?: number
  /** Prepare the held slide pose; pursuers that never slide can skip it. */
  slides?: boolean
  /** Extra half-width, in meters, reserved around the body when spacing characters on screen. */
  clearance?: number
}

export interface CharacterMotion {
  speed: number
  /** Remaining lateral distance to the target lane, in local +X meters. */
  laneOffset: number
  airborne: boolean
  sliding: boolean
}

interface LegBend {
  bone: THREE.Object3D
  rest: THREE.Quaternion
  axis: THREE.Vector3
  angle: number
}

interface Probe {
  mesh: THREE.SkinnedMesh
  index: number
}

const damp = (from: number, to: number, rate: number, dt: number): number =>
  from + (to - from) * (1 - Math.exp(-rate * dt))

/** Octagon that encloses an ellipse fitted to the given half extents. */
export function ring(cx: number, y: number, cz: number, hx: number, hz: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  const grow = 1 / Math.cos(Math.PI / 8)
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    points.push(new THREE.Vector3(cx + Math.cos(a) * hx * grow, y, cz + Math.sin(a) * hz * grow))
  }
  return points
}

export class RunnerCharacter {
  readonly root = new THREE.Group()
  /** Points in root space that bound every pose, used to keep two characters apart on screen. */
  readonly envelope: THREE.Vector3[] = []
  private readonly body = new THREE.Group()
  private readonly pivot = new THREE.Group()
  private readonly facing = new THREE.Group()
  private readonly frontFill = { value: new THREE.Vector3(0, 0, 1) }
  private readonly backFill = { value: new THREE.Vector3(0, 0, -1) }
  private readonly fillStrength = { value: 1 }
  private readonly probes: Probe[] = []
  private readonly tmp = new THREE.Vector3()
  private readonly toRoot = new THREE.Matrix4()
  private mixer: THREE.AnimationMixer | null = null
  private action: THREE.AnimationAction | null = null
  private slidePose: THREE.AnimationAction | null = null
  private readonly bends: LegBend[] = []
  private readonly bendQ = new THREE.Quaternion()
  private groundLift = 0
  private speedScale = BASE_TIME_SCALE
  private air = 0
  private slide = 0
  private readonly url: string
  private readonly phase: number
  private readonly slides: boolean
  private readonly clearance: number
  private cinematic: 'none' | 'fallen' | 'pin' = 'none'
  private cinematicT = 0
  private readonly cineBones: { bone: THREE.Object3D; rest: THREE.Quaternion }[] = []
  private model: THREE.Object3D | null = null

  constructor({ url = RUNNER_MODEL_URL, phase = 0, slides = true, clearance = PLAYER_CLEARANCE }: CharacterOptions = {}) {
    this.url = url
    this.phase = phase
    this.slides = slides
    this.clearance = clearance
    this.facing.rotation.y = PLAYER_FORWARD_YAW - MODEL_FORWARD_YAW
    this.facing.scale.setScalar(MODEL_SCALE)
    this.facing.position.y = -HIP_HEIGHT
    this.pivot.position.y = HIP_HEIGHT
    this.pivot.add(this.facing)
    this.body.add(this.pivot)
    this.root.add(this.body)
  }

  get loaded(): boolean {
    return this.mixer !== null
  }

  get timeScale(): number {
    return this.mixer?.timeScale ?? 0
  }

  /** Brings the character into the scene once `gltf` is parsed. */
  load(gltf: GLTF): void {
    const clip = THREE.AnimationClip.findByName(gltf.animations, RUN_CLIP)
    if (!clip) throw new Error(`Animation clip "${RUN_CLIP}" missing from ${this.url}`)

    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return
      o.castShadow = true
      o.frustumCulled = false
      this.collectProbes(o)
      const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of materials) if (m instanceof THREE.MeshStandardMaterial) this.addFillLighting(m)
    })
    if (!this.probes.length) throw new Error(`No skinned mesh in ${this.url}`)

    this.facing.add(gltf.scene)
    this.model = gltf.scene
    const mixer = new THREE.AnimationMixer(gltf.scene)
    const action = mixer.clipAction(clip)
    action.setLoop(THREE.LoopRepeat, Infinity)
    action.play()

    let lowest = Infinity
    const samples: THREE.Vector3[] = []
    for (let i = 0; i < 14; i++) {
      mixer.setTime((clip.duration * i) / 14)
      lowest = Math.min(lowest, this.lowestPoint(samples))
    }
    this.groundLift = -lowest
    this.buildEnvelope(samples)
    if (this.slides) {
      mixer.setTime(clip.duration * SLIDE_PHASE)
      this.findLegBends(gltf.scene)
      // The mixer allows one action per clip, so the held slide pose wraps the same tracks.
      this.slidePose = mixer.clipAction(new THREE.AnimationClip('SlideHold', clip.duration, clip.tracks))
      this.slidePose.play()
      this.slidePose.paused = true
      this.slidePose.time = clip.duration * SLIDE_PHASE
    }
    this.body.position.y = this.groundLift
    action.time = clip.duration * 0.2
    this.blendSlide(action, 0)
    mixer.update(0)
    for (const b of this.bends) b.rest.copy(b.bone.quaternion)
    mixer.timeScale = this.speedScale
    this.mixer = mixer
    this.action = action
  }

  reset(speed: number): void {
    this.speedScale = this.scaleForSpeed(speed)
    this.air = 0
    this.slide = 0
    this.clearCinematic()
    this.body.rotation.set(0, 0, 0)
    this.pivot.rotation.set(0, 0, 0)
    this.body.position.y = this.groundLift
    this.root.rotation.set(0, this.root.rotation.y, 0)
    if (this.mixer && this.action) {
      this.mixer.timeScale = this.speedScale
      this.restoreLegs()
      this.restoreCineBones()
      this.blendSlide(this.action, 0)
      this.action.paused = false
      this.action.time = this.action.getClip().duration * this.phase
      this.mixer.update(0)
    }
  }

  /** Freeze the run cycle and switch to a catch-cinematic pose. */
  beginCinematic(kind: 'fallen' | 'pin'): void {
    this.cinematic = kind
    this.cinematicT = 0
    this.cacheCineBones()
    this.restoreLegs()
    if (this.action) {
      this.action.paused = true
      this.blendSlide(this.action, 0)
      this.action.time = this.action.getClip().duration * 0.5
    }
    if (this.mixer) {
      this.mixer.timeScale = 0
      this.mixer.update(0)
    }
    this.storeCineRests()
  }

  clearCinematic(): void {
    if (this.cinematic === 'none') return
    this.restoreCineBones()
    this.cinematic = 'none'
    this.cinematicT = 0
    this.body.rotation.set(0, 0, 0)
    this.pivot.rotation.set(0, 0, 0)
    this.body.position.y = this.groundLift
    if (this.action) this.action.paused = false
    if (this.mixer) this.mixer.update(0)
  }

  updateCinematic(dt: number): void {
    if (this.cinematic === 'none' || !this.mixer) return
    this.cinematicT += dt
    const struggle = Math.sin(this.cinematicT * 11)
    this.restoreCineBones()
    this.mixer.update(0)
    this.storeCineRests()
    if (this.cinematic === 'fallen') {
      // Bind pose stands facing +Z. A quarter turn around X lays the runner face-down, head leading down the track.
      this.poseBind()
      this.body.rotation.x = Math.PI / 2
      this.body.rotation.y = 0
      this.body.rotation.z = struggle * 0.03
      this.pivot.rotation.x = 0
      this.body.position.y = 0
      const lowest = this.lowestPoint()
      this.body.position.y += 0.02 - lowest
      return
    }
    // Stand beside the prone back, lean in, and reach both hands down onto it.
    this.poseBind()
    this.body.rotation.x = 0.42
    this.body.rotation.z = 0
    this.body.rotation.y = 0.9
    this.pivot.rotation.x = 0.16
    this.body.position.y = this.groundLift
    this.twistBone('Spine', 0.36, 0, 0)
    this.twistBone('Spine1', 0.18, 0, 0)
    this.twistBone('Head', 0.28, -0.1, 0)
    this.twistBone('LeftArm', 1.2, 0.25, 0.45)
    this.twistBone('RightArm', 1.28, -0.12, -0.3)
    this.twistBone('LeftForeArm', 0.28, 0.06, 0)
    this.twistBone('RightForeArm', 0.32, -0.06, 0)
    this.twistBone('LeftUpLeg', -0.08, 0.06, 0.1)
    this.twistBone('RightUpLeg', -0.04, -0.04, -0.08)
    const lowest = this.lowestPoint()
    if (lowest < 0.015) this.body.position.y += 0.015 - lowest
  }

  get posing(): boolean {
    return this.cinematic !== 'none'
  }

  update(dt: number, motion: CharacterMotion): void {
    if (this.cinematic !== 'none') {
      this.updateCinematic(dt)
      return
    }
    if (!this.mixer || !this.action) return
    this.speedScale = damp(this.speedScale, this.scaleForSpeed(motion.speed), 3, dt)
    this.slide = damp(this.slide, motion.sliding ? 1 : 0, motion.sliding ? 18 : 12, dt)
    this.air = damp(this.air, motion.airborne && !motion.sliding ? 1 : 0, 14, dt)

    const hold = Math.max(this.air * 0.85, this.slide * 0.95)
    this.mixer.timeScale = this.speedScale * (1 - hold)
    this.restoreLegs()
    this.blendSlide(this.action, this.slide)
    this.mixer.update(dt)
    for (const b of this.bends) {
      b.rest.copy(b.bone.quaternion)
      b.bone.quaternion.premultiply(this.bendQ.setFromAxisAngle(b.axis, b.angle * this.slide))
    }

    // Positive Z rotation tilts the head toward -X; negative X rotation leans it back.
    const roll = -THREE.MathUtils.clamp(motion.laneOffset * 0.5, -MAX_ROLL, MAX_ROLL)
    this.body.rotation.z = damp(this.body.rotation.z, roll, 14, dt)
    this.pivot.rotation.x = -(JUMP_PITCH * this.air + SLIDE_PITCH * this.slide)

    if (motion.airborne) {
      this.body.position.y = damp(this.body.position.y, this.groundLift, 14, dt)
    } else if (Math.abs(this.body.rotation.z) + Math.abs(this.pivot.rotation.x) > 0.005) {
      this.body.position.y -= this.lowestPoint()
    } else {
      this.body.position.y = damp(this.body.position.y, this.groundLift, 20, dt)
    }
  }

  /** Keeps the fill lights in front of and behind the runner whatever the track heading. */
  updateLighting(camera: THREE.Camera, strength: number): void {
    if (!this.mixer) return
    camera.updateMatrixWorld()
    const yaw = this.root.rotation.y
    this.frontFill.value.set(0.45, 0.55, 0.85).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw)
    this.backFill.value.set(-0.45, 0.5, -0.9).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw)
    this.frontFill.value.transformDirection(camera.matrixWorldInverse)
    this.backFill.value.transformDirection(camera.matrixWorldInverse)
    this.fillStrength.value = strength
  }

  private blendSlide(run: THREE.AnimationAction, amount: number): void {
    run.setEffectiveWeight(1 - amount)
    this.slidePose?.setEffectiveWeight(amount)
  }

  /** Swings the thighs forward and softens the knees so the legs extend ahead during a slide. */
  private findLegBends(model: THREE.Object3D): void {
    this.root.updateMatrixWorld(true)
    const toLocal = this.root.getWorldQuaternion(new THREE.Quaternion()).invert()
    const tweak = (name: string, angle: number): void => {
      const bone = model.getObjectByName(`mixamorig${name}`) ?? model.getObjectByName(`mixamorig:${name}`)
      if (!bone?.parent) return
      const parentInv = bone.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(toLocal).invert()
      const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(parentInv)
      this.bends.push({ bone, rest: bone.quaternion.clone(), axis, angle })
    }
    for (const side of ['Left', 'Right']) {
      tweak(`${side}UpLeg`, side === 'Left' ? -0.45 : -0.6)
      tweak(`${side}Leg`, side === 'Left' ? -0.2 : -0.35)
    }
  }

  private restoreLegs(): void {
    // The mixer skips rewriting unchanged values, so undo last frame's offsets first.
    for (const b of this.bends) b.bone.quaternion.copy(b.rest)
  }

  private bone(short: string): THREE.Object3D | undefined {
    if (!this.model) return undefined
    return this.model.getObjectByName(`mixamorig${short}`) ?? this.model.getObjectByName(`mixamorig:${short}`)
  }

  private cacheCineBones(): void {
    if (this.cineBones.length) return
    for (const name of ['Hips', 'Spine', 'Spine1', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg']) {
      const bone = this.bone(name)
      if (bone) this.cineBones.push({ bone, rest: bone.quaternion.clone() })
    }
  }

  private storeCineRests(): void {
    for (const b of this.cineBones) b.rest.copy(b.bone.quaternion)
  }

  private restoreCineBones(): void {
    for (const b of this.cineBones) b.bone.quaternion.copy(b.rest)
  }

  private poseBind(): void {
    if (!this.model) return
    const posed = new Set<THREE.Skeleton>()
    this.model.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh) || posed.has(o.skeleton)) return
      o.skeleton.pose()
      posed.add(o.skeleton)
    })
  }

  private twistBone(short: string, x: number, y: number, z: number): void {
    const bone = this.bone(short)
    if (!bone) return
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'))
    bone.quaternion.multiply(q)
  }

  private scaleForSpeed(speed: number): number {
    return BASE_TIME_SCALE * Math.pow(Math.max(1, speed) / START_SPEED, 0.75)
  }

  private lowestPoint(samples?: THREE.Vector3[]): number {
    this.root.updateMatrixWorld(true)
    this.toRoot.copy(this.root.matrixWorld).invert()
    let min = Infinity
    for (const { mesh, index } of this.probes) {
      mesh.getVertexPosition(index, this.tmp)
      const y = this.tmp.applyMatrix4(mesh.matrixWorld).applyMatrix4(this.toRoot).y
      samples?.push(this.tmp.clone())
      if (y < min) min = y
    }
    return min
  }

  /** Stores a few rings around the swept run cycle so spacing stays steady from frame to frame. */
  private buildEnvelope(samples: THREE.Vector3[]): void {
    let top = 0
    for (const s of samples) top = Math.max(top, s.y + this.groundLift)
    const step = top / ENVELOPE_BANDS
    for (let b = 0; b < ENVELOPE_BANDS; b++) {
      const y0 = b * step
      const box = new THREE.Box3()
      for (const s of samples) {
        const y = s.y + this.groundLift
        if (y < y0 - 0.05 || y > y0 + step + 0.05) continue
        this.tmp.set(s.x, y, s.z)
        box.expandByPoint(this.tmp)
      }
      if (box.isEmpty()) continue
      // Leaning shifts the upper body more than the feet; slides push the feet forward.
      const padX = this.clearance * (0.5 + 0.5 * (b / (ENVELOPE_BANDS - 1)))
      const padZ = this.slides ? 0.3 : 0
      const cx = (box.min.x + box.max.x) / 2
      const cz = (box.min.z + box.max.z) / 2
      const hx = (box.max.x - box.min.x) / 2 + padX
      const hz = (box.max.z - box.min.z) / 2 + padZ
      for (const y of [y0, y0 + step]) this.envelope.push(...ring(cx, y, cz, hx, hz))
    }
  }

  /** Keeps the extreme bind-pose vertices of each bone to measure ground contact cheaply. */
  private collectProbes(mesh: THREE.SkinnedMesh): void {
    const pos = mesh.geometry.getAttribute('position')
    const joints = mesh.geometry.getAttribute('skinIndex')
    const weights = mesh.geometry.getAttribute('skinWeight')
    const dirs: THREE.Vector3[] = []
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1])
        for (const z of [-1, 0, 1]) if (x || y || z) dirs.push(new THREE.Vector3(x, y, z).normalize())

    const best = new Map<number, { score: number; index: number }[]>()
    const p = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      let k = 0
      for (let c = 1; c < 4; c++) if (weights.getComponent(i, c) > weights.getComponent(i, k)) k = c
      const bone = joints.getComponent(i, k)
      let slots = best.get(bone)
      if (!slots) best.set(bone, (slots = dirs.map(() => ({ score: -Infinity, index: i }))))
      p.fromBufferAttribute(pos, i)
      dirs.forEach((d, n) => {
        const s = p.dot(d)
        if (s > slots![n]!.score) slots![n] = { score: s, index: i }
      })
    }
    const chosen = new Set<number>()
    for (const slots of best.values()) for (const s of slots) chosen.add(s.index)
    for (const index of chosen) this.probes.push({ mesh, index })
  }

  /** Soft wrap-around front and back fill applied only to the runner, leaving scene lighting intact. */
  private addFillLighting(material: THREE.MeshStandardMaterial): void {
    if (material.roughnessMap) {
      material.roughnessMap = null
      material.roughness = 0.62
    }
    if (material.normalScale) material.normalScale.setScalar(0.6)
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFrontFill = this.frontFill
      shader.uniforms.uBackFill = this.backFill
      shader.uniforms.uFillStrength = this.fillStrength
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uFrontFill;
uniform vec3 uBackFill;
uniform float uFillStrength;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `float frontWrap = saturate( dot( normal, uFrontFill ) * 0.5 + 0.5 );
float backWrap = saturate( dot( normal, uBackFill ) * 0.5 + 0.5 );
vec3 fillLight = vec3( 1.0, 0.96, 0.9 ) * frontWrap * frontWrap * 0.55
  + vec3( 0.92, 0.96, 1.0 ) * backWrap * backWrap * 0.8
  + vec3( 0.12 );
float rim = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.4 );
outgoingLight += diffuseColor.rgb * fillLight * uFillStrength + vec3( 0.16, 0.18, 0.22 ) * rim * uFillStrength;
#include <opaque_fragment>`,
        )
    }
    material.customProgramCacheKey = () => 'runner-fill'
    material.needsUpdate = true
  }
}
