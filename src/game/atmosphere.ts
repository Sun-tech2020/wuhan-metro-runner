import * as THREE from 'three'
import { Rng } from './rng.ts'
import { LOW_POWER } from './scenery.ts'

export const GOLDEN_FOG = 0xeab27c
export const DAY_FOG = 0xcfe0ea

/** Gradient sky with a low sun and soft cloud bands; its horizon matches the fog color. */
export class Sky {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private readonly u = {
    zenith: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    glow: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0.55, 0.13, 0.82).normalize() },
    sunPower: { value: 1 },
  }

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.u,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      vertexShader: `varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 zenith; uniform vec3 mid; uniform vec3 horizon; uniform vec3 glow; uniform vec3 sunDir; uniform float sunPower;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.16, h));
  c = mix(c, zenith, smoothstep(0.12, 0.55, h));
  float s = max(dot(d, sunDir), 0.0);
  c += glow * (pow(s, 6.0) * 0.28 + pow(s, 48.0) * 0.35) * sunPower * smoothstep(0.0, 0.08, h);
  float band = sin(d.x * 5.0 + d.z * 3.0 + sin(d.z * 7.0 - d.x * 2.0) * 1.3) * sin(h * 34.0 + d.x * 4.0);
  float cloud = smoothstep(0.25, 0.9, band) * smoothstep(0.05, 0.12, h) * (1.0 - smoothstep(0.25, 0.45, h));
  c = mix(c, mix(mid, glow, 0.45), cloud * 0.22);
  c = mix(c, vec3(1.0, 0.92, 0.75), smoothstep(0.9993, 0.9996, s) * sunPower);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 12), material)
    this.mesh.renderOrder = -10
    this.mesh.frustumCulled = false
    this.setMood(true)
  }

  setMood(golden: boolean): void {
    this.setNight(golden ? 0 : 1)
  }

  /** Blends the golden Wuhan dusk into the neon night sky. */
  setNight(amount: number): void {
    const t = Math.min(1, Math.max(0, amount))
    this.u.zenith.value.set(0x7590ad).lerp(new THREE.Color(0x170d33), t)
    this.u.mid.value.set(0xecab80).lerp(new THREE.Color(0x46185c), t)
    this.u.horizon.value.set(GOLDEN_FOG).lerp(new THREE.Color(0xe85c74), t)
    this.u.glow.value.set(0xffb060).lerp(new THREE.Color(0xff9e5e), t)
    this.u.sunPower.value = 1 - t * 0.72
  }
}

/** Layered far hills and the riverfront skyline, painted on a ring that follows the camera. */
export class Backdrop {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>
  private readonly golden: THREE.CanvasTexture
  private readonly night: THREE.CanvasTexture
  private drop = 0

  constructor() {
    this.golden = paintBackdrop(GOLDEN_FOG, [0xa98074, 0x8f6a68, 0x7a5c55], 0xffd890)
    this.night = paintBackdrop(0x241445, [0x2a1848, 0x3a1d52, 0x4a2458], 0xffd65e, true)
    const material = new THREE.MeshBasicMaterial({ map: this.golden, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false })
    // The ring's lower edge starts below eye level at the fog line.
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(320, 320, 120, 48, 1, true), material)
    this.mesh.renderOrder = -5
    this.mesh.frustumCulled = false
  }

  setMood(golden: boolean): void {
    this.setNight(golden ? 0 : 1)
  }

  setNight(amount: number): void {
    const night = amount > 0.45
    this.drop = night ? -8 : 0
    this.mesh.material.map = night ? this.night : this.golden
  }

  follow(camera: THREE.Camera): void {
    // Canvas row 78% is the waterline.
    this.mesh.position.set(camera.position.x, 28 + this.drop, camera.position.z)
  }
}

function paintBackdrop(fog: number, layers: number[], light: number, lit = false): THREE.CanvasTexture {
  const W = 2048
  const H = 256
  const base = H * 0.78
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rng = new Rng(91)
  const haze = new THREE.Color(fog)
  const tone = (hex: number, mix: number): string => `#${new THREE.Color(hex).lerp(haze, mix).getHexString()}`
  const TAU = Math.PI * 2

  const ridge = (height: number, color: string, phase: number, gate: number): void => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, H)
    for (let x = 0; x <= W; x += 8) {
      const a = (x / W) * TAU
      const n = Math.sin(a * 3 + phase) * 0.5 + Math.sin(a * 7 + phase * 2) * 0.3 + Math.sin(a * 17 + phase) * 0.12
      ctx.lineTo(x, base - Math.max(0, n + gate) * height)
    }
    ctx.lineTo(W, H)
    ctx.fill()
  }
  ridge(90, tone(layers[2]!, 0.62), 1.3, 0.35)

  const windows = tone(light, 0.35)
  const blocks = (color: string, maxH: number, lit: boolean, phase: number): void => {
    let x = 0
    while (x < W - 40) {
      const w = rng.range(7, 20)
      const a = (x / W) * TAU
      const density = Math.sin(a * 4 + phase) * 0.5 + 0.55
      if (density > 0.3 && rng.chance(0.85)) {
        const h = (20 + rng.next() ** 1.8 * maxH) * Math.min(1, density)
        ctx.fillStyle = color
        ctx.fillRect(x, base - h, w, H)
        if (rng.chance(0.25)) ctx.fillRect(x + w * 0.25, base - h - 10, w * 0.5, 12)
        if (h > 110) ctx.fillRect(x + w / 2 - 1, base - h - 26, 2, 26)
        if (lit) {
          ctx.fillStyle = windows
          for (let y = base - h + 6; y < base - 8; y += 9) if (rng.chance(0.3)) ctx.fillRect(x + 2 + rng.next() * (w - 6), y, 3, 3)
        }
      }
      x += w + rng.range(0, 6)
    }
  }
  blocks(tone(layers[0]!, 0.5), 150, lit, 0.4)
  blocks(tone(layers[1]!, 0.38), 105, true, 0.7)

  // A slim TV tower and a cable-stayed bridge mark the far bank.
  ctx.fillStyle = ctx.strokeStyle = tone(layers[1]!, 0.35)
  for (const tx of [420, 1450]) {
    ctx.fillRect(tx - 2, base - 175, 4, 180)
    ctx.beginPath()
    ctx.ellipse(tx, base - 130, 10, 8, 0, 0, TAU)
    ctx.fill()
    const bx = tx + 260
    ctx.lineWidth = 1.5
    ctx.fillRect(bx - 130, base - 24, 260, 4)
    for (const px of [bx - 60, bx + 60]) {
      ctx.fillRect(px - 3, base - 110, 6, 120)
      for (let k = 1; k <= 5; k++) {
        for (const s of [-1, 1]) {
          ctx.beginPath()
          ctx.moveTo(px, base - 105 + k * 6)
          ctx.lineTo(px + s * k * 12, base - 22)
          ctx.stroke()
        }
      }
    }
  }
  ridge(34, tone(layers[2]!, 0.45), 4.1, 0.6)

  // Melt the top softly and dissolve the foot into a band of river and mist.
  const fade = ctx.createLinearGradient(0, base - 90, 0, base)
  fade.addColorStop(0, 'rgba(0,0,0,0)')
  fade.addColorStop(1, tone(fog, 1))
  ctx.globalAlpha = 0.75
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = fade
  ctx.fillRect(0, base - 90, W, 90)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = tone(layers[0]!, 0.55)
  ctx.fillRect(0, base, W, H - base)
  ctx.fillStyle = tone(fog, 1)
  ctx.fillRect(0, base - 1, W, 3)
  ctx.fillStyle = tone(light, 0.5)
  for (let i = 0; i < 160; i++) ctx.fillRect(rng.range(0, W), base + 4 + rng.range(0, 14), rng.range(6, 24), 1.5)
  const foot = ctx.createLinearGradient(0, base + 8, 0, H)
  foot.addColorStop(0, 'rgba(0,0,0,0)')
  foot.addColorStop(0.6, tone(fog, 1))
  ctx.fillStyle = foot
  ctx.fillRect(0, base + 8, W, H)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.repeat.x = 2
  return tex
}

function sprite(draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  draw(c.getContext('2d')!)
  return new THREE.CanvasTexture(c)
}

const dummy = new THREE.Object3D()

/** Footstep dust and drifting leaves. Both use fixed-size pools. */
export class Particles {
  readonly root = new THREE.Group()
  private readonly dustCount = 56
  private readonly dustPos = new Float32Array(this.dustCount * 3)
  private readonly dustLife = new Float32Array(this.dustCount)
  private readonly dustVel = new Float32Array(this.dustCount * 3)
  private readonly dustGeo = new THREE.BufferGeometry()
  private readonly leaves: THREE.InstancedMesh
  private readonly leafData: Array<{ x: number; y: number; z: number; p: number }> = []
  private seeded = false
  private cursor = 0
  private timer = 0
  private time = 0

  constructor() {
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3))
    this.dustGeo.setAttribute('life', new THREE.BufferAttribute(this.dustLife, 1))
    const puff = sprite((ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
      g.addColorStop(0, 'rgba(255,255,255,0.9)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 64, 64)
    })
    const dust = new THREE.Points(
      this.dustGeo,
      new THREE.ShaderMaterial({
        uniforms: { map: { value: puff }, tint: { value: new THREE.Color(0xd8c2a0) }, scale: { value: 400 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute float life; uniform float scale; varying float vLife;
void main() { vLife = life; vec4 mv = modelViewMatrix * vec4(position, 1.0);
gl_PointSize = life > 0.0 ? (0.9 - life * 0.55) * scale / -mv.z : 0.0; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying float vLife;
void main() { gl_FragColor = vec4(tint, texture2D(map, gl_PointCoord).a * vLife * 0.5);
#include <colorspace_fragment>
}`,
      }),
    )
    dust.frustumCulled = false

    const leaf = sprite((ctx) => {
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.moveTo(32, 4)
      ctx.quadraticCurveTo(58, 32, 32, 60)
      ctx.quadraticCurveTo(6, 32, 32, 4)
      ctx.fill()
    })
    const count = LOW_POWER ? 36 : 64
    this.leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: leaf, alphaTest: 0.5, side: THREE.DoubleSide }), count)
    this.leaves.frustumCulled = false
    const colors = [0xe8a33a, 0xd4692e, 0xf2b6c4, 0xc9b04a]
    for (let i = 0; i < count; i++) {
      this.leaves.setColorAt(i, new THREE.Color(colors[i % colors.length]))
      this.leafData.push({ x: 0, y: 0, z: 0, p: Math.random() * 6.28 })
    }
    this.root.add(dust, this.leaves)
  }

  reset(): void {
    this.dustLife.fill(0)
    this.seeded = false
  }

  emit(at: THREE.Vector3, n = 1): void {
    this.puff(at, n, 0.4, 1.4)
  }

  /** Wide comic burst used when the auntie pins the runner. */
  burst(at: THREE.Vector3, n = 36): void {
    this.puff(at, n, 1.35, 3.4)
  }

  private puff(at: THREE.Vector3, n: number, spread: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const k = this.cursor
      this.cursor = (k + 1) % this.dustCount
      this.dustLife[k] = 1
      this.dustPos.set([at.x + (Math.random() - 0.5) * spread, at.y + 0.08, at.z + (Math.random() - 0.5) * spread], k * 3)
      this.dustVel.set([(Math.random() - 0.5) * speed, 0.7 + Math.random() * 1.1, (Math.random() - 0.5) * speed], k * 3)
    }
  }

  update(dt: number, camera: THREE.PerspectiveCamera, feet: THREE.Vector3, stepping: boolean, leaves: boolean): void {
    this.time += dt
    this.timer -= dt
    if (stepping && this.timer <= 0) {
      this.timer = 0.11
      this.emit(feet)
    }
    const dust = this.root.children[0] as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
    dust.material.uniforms.scale!.value = innerHeight * 0.8 * Math.min(devicePixelRatio, 1.75)
    for (let k = 0; k < this.dustCount; k++) {
      if (this.dustLife[k]! <= 0) continue
      this.dustLife[k] = Math.max(0, this.dustLife[k]! - dt * 2.4)
      for (let a = 0; a < 3; a++) this.dustPos[k * 3 + a]! += this.dustVel[k * 3 + a]! * dt
    }
    this.dustGeo.attributes.position!.needsUpdate = true
    this.dustGeo.attributes.life!.needsUpdate = true

    this.leaves.visible = leaves
    if (!leaves) return
    const cam = camera.position
    const half = 16
    this.leafData.forEach((l, i) => {
      if (!this.seeded) {
        l.x = cam.x + (Math.random() - 0.5) * half * 2
        l.z = cam.z + (Math.random() - 0.5) * half * 2
        l.y = Math.random() * 6
      }
      l.x += (Math.sin(this.time + l.p) * 0.8 + 0.9) * dt
      l.z += Math.cos(this.time * 0.7 + l.p) * 0.5 * dt
      l.y -= 0.9 * dt
      if (l.y < 0) l.y += 6
      l.x = cam.x + THREE.MathUtils.euclideanModulo(l.x - cam.x + half, half * 2) - half
      l.z = cam.z + THREE.MathUtils.euclideanModulo(l.z - cam.z + half, half * 2) - half
      dummy.position.set(l.x, l.y, l.z)
      dummy.rotation.set(this.time * 2 + l.p, this.time * 1.5 + l.p, l.p)
      // Keep leaves off the lens.
      dummy.scale.setScalar(Math.min(1, Math.max(0, (Math.hypot(l.x - cam.x, l.z - cam.z) - 3) / 3)))
      dummy.updateMatrix()
      this.leaves.setMatrixAt(i, dummy.matrix)
    })
    this.seeded = true
    this.leaves.instanceMatrix.needsUpdate = true
  }
}
