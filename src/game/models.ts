import * as THREE from 'three'
import { glazeTexture, metalTexture, signTexture, stripeTexture, trainTexture, woodTexture } from './textures.ts'

export class Palette {
  stonePlain = new THREE.MeshStandardMaterial({ color: 0x7a7566, roughness: 0.9 })
  moss = new THREE.MeshStandardMaterial({ color: 0x4f6a38, roughness: 0.95 })
  red = new THREE.MeshStandardMaterial({ color: 0x9b1c1c, roughness: 0.55 })
  redDark = new THREE.MeshStandardMaterial({ color: 0x6f1212, roughness: 0.6 })
  gold = new THREE.MeshStandardMaterial({ color: 0xe0b33a, metalness: 0.35, roughness: 0.4 })
  glaze = new THREE.MeshStandardMaterial({ map: tiled(glazeTexture(), 2, 2), roughness: 0.35, metalness: 0.15 })
  lantern = new THREE.MeshStandardMaterial({ color: 0xe5321e, emissive: 0xb02a10, roughness: 0.45 })
  wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.8 })
  steel = new THREE.MeshStandardMaterial({ map: metalTexture(), color: 0x8b95a1, metalness: 0.55, roughness: 0.4 })
  steelDark = new THREE.MeshStandardMaterial({ color: 0x3d4652, metalness: 0.5, roughness: 0.45 })
  caution = new THREE.MeshStandardMaterial({ map: stripeTexture(), emissive: 0x3a2a00, roughness: 0.6 })
  concrete = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.85 })
  rail = new THREE.MeshStandardMaterial({ color: 0xc5ccd4, metalness: 0.7, roughness: 0.3 })
  sleeper = new THREE.MeshStandardMaterial({ color: 0x4a4036, roughness: 0.9 })
  tunnel = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.8 })
  pink = new THREE.MeshStandardMaterial({ map: trainTexture(), roughness: 0.4, metalness: 0.15 })
  pinkSolid = new THREE.MeshStandardMaterial({ color: 0xf2a0c4, roughness: 0.4 })
  glass = new THREE.MeshStandardMaterial({ color: 0x8fd4ea, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.85 })
  river = new THREE.MeshStandardMaterial({ color: 0x3d8eaa, roughness: 0.22, metalness: 0.18 })
  city = new THREE.MeshStandardMaterial({ color: 0x8ea0b0, roughness: 0.7 })
  viaduct = new THREE.MeshStandardMaterial({ color: 0xd5dbe2, roughness: 0.55 })
  platform = new THREE.MeshStandardMaterial({ color: 0xcfc6b8, roughness: 0.8 })
  tunnelWall = new THREE.MeshStandardMaterial({ color: 0x4a5562, roughness: 0.75 })
  lamp = new THREE.MeshStandardMaterial({ color: 0xfff1c2, emissive: 0xffd27a, emissiveIntensity: 1.4, roughness: 0.3 })
  noodle = new THREE.MeshStandardMaterial({ color: 0xf0d9a0, roughness: 0.7 })
  skin = new THREE.MeshStandardMaterial({ color: 0xe8b894, roughness: 0.7 })
  cloth = new THREE.MeshStandardMaterial({ color: 0x2b4c7e, roughness: 0.7 })
  pants = new THREE.MeshStandardMaterial({ color: 0x1f2933, roughness: 0.75 })
  apron = new THREE.MeshStandardMaterial({ color: 0xc23b4a, roughness: 0.7 })
  cherry = new THREE.MeshStandardMaterial({ color: 0xff8fb8, roughness: 0.45, emissive: 0x5a2038 })
  shield = new THREE.MeshStandardMaterial({ color: 0xf2d48a, roughness: 0.5, emissive: 0x4a3810 })
  cream = new THREE.MeshStandardMaterial({ color: 0xfff4e4, roughness: 0.55, emissive: 0x3a3224, emissiveIntensity: 0.18 })
}

function tiled(tex: THREE.Texture, x: number, y: number): THREE.Texture {
  tex.repeat.set(x, y)
  return tex
}

export function makeRunner(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.28), p.pants)
  hips.position.y = 0.78
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.52, 0.3), p.cloth)
  torso.position.y = 1.12
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.18), p.redDark)
  pack.position.set(0, 1.16, -0.24)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), p.skin)
  head.position.y = 1.52
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 10, 8, 0, Math.PI * 2, 0, 1.2), p.pants)
  hair.position.y = 1.56
  const lArm = limb(p.cloth, 0.1, 0.42)
  lArm.position.set(-0.32, 1.28, 0)
  const rArm = limb(p.cloth, 0.1, 0.42)
  rArm.position.set(0.32, 1.28, 0)
  const lLeg = limb(p.pants, 0.12, 0.62)
  lLeg.position.set(-0.12, 0.68, 0)
  const rLeg = limb(p.pants, 0.12, 0.62)
  rLeg.position.set(0.12, 0.68, 0)
  g.add(hips, torso, pack, head, hair, lArm, rArm, lLeg, rLeg)
  g.userData = { lArm, rArm, lLeg, rLeg, torso }
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true
    }
  })
  return g
}

export function makeAuntie(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.28, 0.34), p.pants)
  hips.position.y = 0.72
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.38), p.apron)
  body.position.y = 1.12
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.32), p.cream)
  collar.position.y = 1.42
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 12), p.skin)
  head.position.y = 1.66
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.7 }))
  bun.position.set(0, 1.88, -0.04)
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), p.pants)
  eyeL.position.set(-0.07, 1.68, 0.2)
  const eyeR = eyeL.clone()
  eyeR.position.x = 0.07
  const armL = limb(p.skin, 0.07, 0.38)
  armL.position.set(-0.38, 1.22, 0.08)
  armL.rotation.x = -0.8
  const armR = limb(p.skin, 0.07, 0.38)
  armR.position.set(0.38, 1.22, 0.12)
  armR.rotation.x = -1.05
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.12, 12), p.cream)
  bowl.position.set(0.42, 1.18, 0.42)
  const noodles = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), p.noodle)
  noodles.position.set(0.42, 1.26, 0.42)
  noodles.scale.y = 0.42
  const chop = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.42), p.wood)
  chop.position.set(0.5, 1.34, 0.42)
  chop.rotation.x = 0.6
  const lLeg = limb(p.pants, 0.11, 0.5)
  lLeg.position.set(-0.14, 0.52, 0)
  const rLeg = limb(p.pants, 0.11, 0.5)
  rLeg.position.set(0.14, 0.52, 0)
  g.add(hips, body, collar, head, bun, eyeL, eyeR, armL, armR, bowl, noodles, chop, lLeg, rLeg)
  g.userData = { lLeg, rLeg, body, lArm: armL, rArm: armR }
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true
  })
  return g
}

function limb(mat: THREE.Material, r: number, h: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 4, 8), mat)
  m.position.y = -h * 0.15
  return m
}

export function makeYellowCraneTower(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const terrace = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 10.2, 1.6, 8), p.stonePlain)
  terrace.position.y = 0.8
  g.add(terrace)
  let y = 1.6
  const radii = [6.4, 5.6, 4.8, 4.0, 3.2]
  for (let i = 0; i < radii.length; i++) {
    const r = radii[i]!
    const h = 2.5 - i * 0.12
    const story = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h, 8), p.red)
    story.position.y = y + h / 2
    g.add(story)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, h, 6), p.redDark)
      col.position.set(Math.cos(a) * r * 0.96, y + h / 2, Math.sin(a) * r * 0.96)
      g.add(col)
    }
    const eave = new THREE.Mesh(new THREE.CylinderGeometry(r + 2.3, r + 1.5, 0.28, 8), p.glaze)
    eave.position.y = y + h + 0.12
    g.add(eave)
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(r + 2.55, r + 2.2, 0.12, 8), p.gold)
    lip.position.y = y + h + 0.3
    g.add(lip)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 1.3), p.glaze)
      tip.position.set(Math.cos(a) * (r + 2.2), y + h + 0.55, Math.sin(a) * (r + 2.2))
      tip.rotation.y = -a
      tip.rotation.x = 0.55
      g.add(tip)
      if (i < 3) {
        const lan = makeLantern(p)
        lan.position.set(Math.cos(a) * (r + 1.7), y + h - 0.35, Math.sin(a) * (r + 1.7))
        g.add(lan)
      }
    }
    y += h + 0.42
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.8, 8), p.glaze)
  roof.position.y = y + 1.3
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 2.6, 8), p.gold)
  spire.position.y = y + 3.3
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), p.gold)
  pearl.position.y = y + 4.6
  g.add(roof, spire, pearl)
  return g
}

export function makeLantern(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), p.lantern)
  body.scale.y = 1.25
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.08, 8), p.gold)
  cap.position.y = 0.28
  g.add(body, cap)
  return g
}

export function makeSkyline(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const bank = new THREE.Mesh(new THREE.BoxGeometry(90, 2.2, 18), p.stonePlain)
  bank.position.set(0, 0.4, 0)
  g.add(bank)
  const customs = makeJianghanCustoms(p)
  customs.position.set(-16, 1.2, 2)
  const tv = makeTurtleTower(p)
  tv.position.set(14, 0.2, -1)
  g.add(customs, tv)
  return g
}

export function makeJianghanCustoms(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const hall = new THREE.Mesh(new THREE.BoxGeometry(22, 8.4, 9), p.cream)
  hall.position.y = 4.2
  const base = new THREE.Mesh(new THREE.BoxGeometry(23.2, 1.1, 10), p.stonePlain)
  base.position.y = 0.55
  for (const x of [-8.4, -4.2, 4.2, 8.4]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.54, 7.4, 10), p.cream)
    col.position.set(x, 3.8, 4.8)
    g.add(col)
  }
  for (const x of [-6.6, -2.2, 2.2, 6.6]) {
    const arch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 0.2), p.steelDark)
    arch.position.set(x, 3.4, 4.55)
    g.add(arch)
  }
  const tower = new THREE.Mesh(new THREE.BoxGeometry(6.2, 16, 6.2), p.cream)
  tower.position.y = 12.2
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 0.45, 28), p.gold)
  clock.rotation.x = Math.PI / 2
  clock.position.set(0, 15.6, 3.3)
  const face = new THREE.Mesh(new THREE.CircleGeometry(2.2, 28), new THREE.MeshStandardMaterial({ color: 0xf7f1e4, roughness: 0.35 }))
  face.position.set(0, 15.6, 3.55)
  const handH = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 0.08), p.redDark)
  handH.position.set(0, 15.95, 3.64)
  const handM = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.08), p.redDark)
  handM.position.set(0.45, 15.6, 3.64)
  const cap = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 6.8), p.gold)
  cap.position.y = 20.4
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 3.6, 4), p.red)
  roof.position.y = 22.4
  roof.rotation.y = Math.PI / 4
  g.add(hall, base, tower, clock, face, handH, handM, roof, cap)
  return g
}

export function makeTurtleTower(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const hill = new THREE.Mesh(new THREE.SphereGeometry(11, 12, 8), p.moss)
  hill.position.y = 1.6
  hill.scale.set(1.15, 0.42, 1)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.9, 34, 10), p.cream)
  shaft.position.y = 20
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.1, 10), p.steel)
  ring.position.y = 28
  const deck = new THREE.Mesh(new THREE.SphereGeometry(4.6, 16, 12), p.gold)
  deck.position.y = 32.4
  deck.scale.y = 0.78
  const deck2 = new THREE.Mesh(new THREE.SphereGeometry(3.2, 14, 10), p.cream)
  deck2.position.y = 39.1
  deck2.scale.y = 0.76
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 9, 6), p.steelDark)
  mast.position.y = 44.2
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), p.gold)
  tip.position.y = 48.8
  g.add(hill, shaft, ring, deck, deck2, mast, tip)
  return g
}

/** Every obstacle model has its origin on the road surface. */
export function makeLowStone(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.62, 0.7), p.stonePlain)
  base.position.y = 0.31
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.8), p.glaze)
  cap.position.y = 0.69
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.2, 0.74), p.red)
  band.position.y = 0.38
  g.add(base, cap, band)
  return castAll(g)
}

export function makeLanternBeam(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.3, 0.3), p.red)
  beam.position.y = 1.85
  const trim = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.08, 0.34), p.gold)
  trim.position.y = 1.72
  const l = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.1, 6), p.redDark)
  l.position.set(-3.3, 1.05, 0)
  const r = l.clone()
  r.position.x = 3.3
  g.add(beam, trim, l, r)
  for (const x of [-2.15, 0, 2.15]) {
    const lan = makeLantern(p)
    lan.position.set(x, 1.4, 0)
    lan.scale.setScalar(1.35)
    g.add(lan)
  }
  return castAll(g)
}

/** Top of the train roof slab built by makeTrain. */
export const TRAIN_ROOF_TOP = 2.61

export function makeTrain(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.35, 16.4), p.pink)
  body.position.y = 1.28
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.18, 16.5), p.pinkSolid)
  roof.position.y = 2.52
  const nose = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.05, 1.3), p.pinkSolid)
  nose.position.set(0, 1.2, -8.55)
  const tail = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.05, 1.1), p.pinkSolid)
  tail.position.set(0, 1.2, 8.45)
  const win = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 0.08), p.glass)
  win.position.set(0, 1.62, -9.22)
  const rearWin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 0.08), p.glass)
  rearWin.position.set(0, 1.62, 9.02)
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.06), p.cream)
  badge.position.set(0, 1.08, -9.24)
  const dest = makeStationSign('2号线', p, '循礼门')
  dest.scale.set(0.42, 0.28, 0.42)
  dest.position.set(0, 1.55, 8.95)
  dest.rotation.y = Math.PI
  const lampL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), p.lamp)
  lampL.position.set(-0.62, 0.82, -9.28)
  const lampR = lampL.clone()
  lampR.position.x = 0.62
  const tailLampL = lampL.clone()
  tailLampL.position.set(-0.62, 0.82, 9.08)
  const tailLampR = lampR.clone()
  tailLampR.position.set(0.62, 0.82, 9.08)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.18, 16.2), p.cream)
  stripe.position.y = 1.02
  const stripeHi = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 16.2), p.gold)
  stripeHi.position.y = 1.18
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 3.05), p.pinkSolid)
  ramp.position.set(0, 1.15, -8.55)
  ramp.rotation.x = -0.62
  const rearRamp = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.14, 1.7), p.pinkSolid)
  rearRamp.position.set(0, 1.35, 8.55)
  rearRamp.rotation.x = 0.7
  for (let z = -6.4; z <= 6.4; z += 2.4) {
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 1.35), p.glass)
    sideL.position.set(-1.1, 1.72, z)
    const sideR = sideL.clone()
    sideR.position.x = 1.1
    g.add(sideL, sideR)
  }
  g.add(body, roof, nose, tail, win, rearWin, badge, dest, lampL, lampR, tailLampL, tailLampR, stripe, stripeHi, ramp, rearRamp)
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true
  })
  return g
}

export function makeBarrier(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.8, 0.3), p.caution)
  m.position.y = 0.55
  g.add(m)
  for (const x of [-0.7, 0.7]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.45), p.steelDark)
    leg.position.set(x, 0.475, 0)
    g.add(leg)
  }
  return castAll(g)
}

export function makeHeightBeam(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.5, 0.3), p.caution)
  beam.position.y = 1.5
  const rod = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.08, 0.08), p.steel)
  rod.position.y = 1.95
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.1, 0.2), p.steel)
  l.position.set(-3.2, 1.05, 0)
  const r = l.clone()
  r.position.x = 3.2
  g.add(beam, rod, l, r)
  return castAll(g)
}

function castAll(g: THREE.Group): THREE.Group {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true
  })
  return g
}

export function makeStationSign(name: string, p: Palette, sub = '武汉地铁 2号线'): THREE.Group {
  const g = new THREE.Group()
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.6, 8), p.steel)
  pole.position.y = 1.3
  const mat = new THREE.MeshStandardMaterial({ map: signTexture(name, sub), roughness: 0.45, metalness: 0.1 })
  const board = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.28, 0.12), mat)
  board.position.y = 2.55
  const back = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.28, 0.12), mat)
  back.position.y = 2.55
  back.rotation.y = Math.PI
  g.add(pole, board, back)
  return g
}

export function makeHangSign(name: string, p: Palette, sub: string): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    map: signTexture(name, sub),
    roughness: 0.4,
    metalness: 0.08,
    emissive: 0x1a2030,
    emissiveIntensity: 0.35,
  })
  const board = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.55, 0.14), mat)
  const back = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.55, 0.14), mat)
  back.rotation.y = Math.PI
  const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), p.steel)
  rodL.position.set(-1.5, 1.05, 0)
  const rodR = rodL.clone()
  rodR.position.x = 1.5
  g.add(board, back, rodL, rodR)
  return g
}

export function makeNoodlePickup(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.18, 12), p.cream)
  const food = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), p.noodle)
  food.position.y = 0.1
  food.scale.y = 0.5
  g.add(bowl, food)
  return g
}

export function makeDoupi(p: Palette): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.4), p.shield)
  return m
}

export function makeMagnet(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const mat = p.wood
  for (const side of [-1, 1]) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.55, 8), mat)
    stick.position.set(side * 0.14, 0.35, 0)
    stick.rotation.z = side * 0.12
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 8), p.red)
    tip.position.set(side * 0.18, 1.02, 0)
    g.add(stick, tip)
  }
  return g
}

export function makePylon(p: Palette): THREE.Group {
  const g = new THREE.Group()
  const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.2, 1.1), p.viaduct)
  col.position.y = -4.8
  const cap = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.45, 1.4), p.viaduct)
  cap.position.y = -0.35
  g.add(col, cap)
  return g
}

export function makeCityBlock(p: Palette, h: number, w: number): THREE.Group {
  const g = new THREE.Group()
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.8), p.city)
  b.position.y = h / 2
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.25, w * 0.8 + 0.3), p.steelDark)
  roof.position.y = h + 0.1
  g.add(b, roof)
  const rows = Math.max(2, Math.floor(h / 1.4))
  for (let r = 0; r < rows; r++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.28, 0.08), p.glass)
    win.position.set(0, 0.8 + r * 1.15, w * 0.42)
    g.add(win)
  }
  return g
}
