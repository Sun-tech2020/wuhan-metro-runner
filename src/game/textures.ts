import * as THREE from 'three'

function canvas(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('canvas')
  draw(ctx, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

export function glazeTexture(): THREE.CanvasTexture {
  return canvas(128, (ctx, size) => {
    ctx.fillStyle = '#d4a017'
    ctx.fillRect(0, 0, size, size)
    ctx.strokeStyle = '#b8860b'
    ctx.lineWidth = 2
    for (let y = 0; y < size; y += 16) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(size, y)
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(255,230,140,0.35)'
    ctx.fillRect(0, 0, size, 10)
  })
}

export function woodTexture(): THREE.CanvasTexture {
  return canvas(128, (ctx, size) => {
    ctx.fillStyle = '#8a5a32'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = `rgba(60,30,12,${0.15 + (i % 5) * 0.05})`
      ctx.beginPath()
      ctx.moveTo(0, i * 8)
      ctx.bezierCurveTo(40, i * 8 + 3, 80, i * 8 - 2, size, i * 8 + 1)
      ctx.stroke()
    }
  })
}

export function riverTexture(): THREE.CanvasTexture {
  return canvas(256, (ctx, size) => {
    const g = ctx.createLinearGradient(0, 0, size, size)
    g.addColorStop(0, '#33788f')
    g.addColorStop(0.5, '#3d88a0')
    g.addColorStop(1, '#33788f')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    ctx.strokeStyle = 'rgba(220,240,255,0.18)'
    for (let i = 0; i < 20; i++) {
      ctx.beginPath()
      ctx.moveTo(0, i * 14)
      ctx.quadraticCurveTo(size * 0.5, i * 14 + 8, size, i * 14)
      ctx.stroke()
    }
  })
}

export function metalTexture(): THREE.CanvasTexture {
  return canvas(128, (ctx, size) => {
    ctx.fillStyle = '#6a7380'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 37) % size, (i * 19) % size, 18, 2)
  })
}

export function trainTexture(): THREE.CanvasTexture {
  return canvas(256, (ctx, size) => {
    ctx.fillStyle = '#f4a6c8'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#e889b4'
    ctx.fillRect(0, 0, size, 28)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 96, size, 18)
    ctx.fillStyle = '#f7d0e2'
    for (let x = 12; x < size; x += 48) {
      ctx.fillStyle = '#7ec8e3'
      ctx.fillRect(x, 48, 32, 36)
      ctx.strokeStyle = '#ffffff'
      ctx.strokeRect(x, 48, 32, 36)
    }
  })
}

export function stripeTexture(): THREE.CanvasTexture {
  return canvas(64, (ctx, size) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f5c518' : '#1f4e9b'
      ctx.fillRect(0, i * 8, size, 8)
    }
  })
}

export function signTexture(title: string, sub: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 192
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.fillStyle = '#111827'
  ctx.fillRect(0, 0, 512, 192)
  ctx.strokeStyle = '#f4a6c8'
  ctx.lineWidth = 10
  ctx.strokeRect(8, 8, 496, 176)
  ctx.fillStyle = '#f8fafc'
  ctx.font = 'bold 72px "WenQuanYi Micro Hei", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(title, 256, 100)
  ctx.fillStyle = '#f4a6c8'
  ctx.font = '32px "WenQuanYi Micro Hei", sans-serif'
  ctx.fillText(sub, 256, 150)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Deterministic noise source so every load paints the same surfaces. */
function noise(seed: number): () => number {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function panel(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('canvas')
  draw(ctx)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.anisotropy = 4
  return tex
}

function speckle(ctx: CanvasRenderingContext2D, size: number, count: number, rand: () => number, light: string, dark: string, max = 3): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 ? light : dark
    const s = 1 + rand() * max
    ctx.fillRect(rand() * size, rand() * size, s, s)
  }
}

/** 青石板路: staggered blue-grey flagstones. Covers the full road width. */
export function bluestoneTexture(): THREE.CanvasTexture {
  return canvas(512, (ctx, size) => {
    const rand = noise(11)
    ctx.fillStyle = '#39413c'
    ctx.fillRect(0, 0, size, size)
    const rows = 12
    const rh = size / rows
    for (let y = 0; y < rows; y++) {
      let x = -rand() * 80
      while (x < size) {
        const w = 70 + rand() * 70
        const v = 112 + rand() * 34
        const top = y * rh
        ctx.fillStyle = `rgb(${v - 14},${v + 2},${v + 12})`
        ctx.fillRect(x + 2, top + 2, w - 4, rh - 4)
        ctx.fillStyle = 'rgba(235,240,240,0.22)'
        ctx.fillRect(x + 2, top + 2, w - 4, 2)
        ctx.fillStyle = 'rgba(20,28,32,0.28)'
        ctx.fillRect(x + 2, top + rh - 5, w - 4, 3)
        ctx.strokeStyle = 'rgba(40,52,58,0.16)'
        ctx.lineWidth = 1
        for (let k = 0; k < 3; k++) {
          const gy = top + 8 + rand() * (rh - 16)
          ctx.beginPath()
          ctx.moveTo(x + 8, gy)
          ctx.lineTo(x + w - 10, gy + rand() * 6 - 3)
          ctx.stroke()
        }
        if (rand() < 0.18) {
          ctx.strokeStyle = 'rgba(35,40,42,0.45)'
          ctx.beginPath()
          const cx = x + w * (0.2 + rand() * 0.6)
          ctx.moveTo(cx, top + 2)
          ctx.lineTo(cx + 7, top + rh * 0.45)
          ctx.lineTo(cx + 3, top + rh - 3)
          ctx.stroke()
        }
        const edge = Math.abs((x + w / 2) / size - 0.5)
        if (rand() < 0.12 + edge * 0.9) {
          ctx.fillStyle = 'rgba(82,112,52,0.55)'
          ctx.fillRect(x + rand() * w * 0.4, top - 1, 10 + rand() * 30, 4)
        }
        x += w
      }
    }
    speckle(ctx, size, 2600, rand, 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.1)')
    // Faint worn guides keep the three lanes readable.
    for (const u of [0.375, 0.625]) {
      ctx.fillStyle = 'rgba(232,214,170,0.32)'
      ctx.fillRect(u * size - 2, 0, 4, size)
    }
    for (const u of [0, 0.93]) {
      ctx.fillStyle = 'rgba(60,84,44,0.45)'
      ctx.fillRect(u * size, 0, 0.07 * size, size)
    }
  })
}

/** 红墙: weathered vermilion plaster over a stone plinth. */
export function redWallTexture(): THREE.CanvasTexture {
  return panel(256, 128, (ctx) => {
    const rand = noise(23)
    ctx.fillStyle = '#b3332a'
    ctx.fillRect(0, 0, 256, 128)
    for (let i = 0; i < 26; i++) {
      const x = rand() * 256
      const y = rand() * 100
      const r = 8 + rand() * 22
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, i % 2 ? 'rgba(90,20,14,0.16)' : 'rgba(240,140,100,0.13)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    speckle(ctx, 256, 700, rand, 'rgba(255,210,180,0.1)', 'rgba(60,10,5,0.14)', 2)
    ctx.fillStyle = 'rgba(60,12,8,0.35)'
    ctx.fillRect(0, 0, 256, 10)
    ctx.fillStyle = '#d9c7a0'
    ctx.fillRect(0, 14, 256, 4)
    ctx.strokeStyle = 'rgba(90,18,12,0.45)'
    ctx.lineWidth = 3
    ctx.strokeRect(22, 30, 212, 58)
    ctx.fillStyle = '#4c4f4c'
    ctx.fillRect(0, 100, 256, 28)
    for (let i = 0; i < 5; i++) {
      const v = 120 + rand() * 25
      ctx.fillStyle = `rgb(${v},${v - 4},${v - 12})`
      ctx.fillRect(i * 51.2 + 1, 102, 49, 25)
    }
  })
}

/** 黛瓦: rows of blue-black roof tiles. */
export function roofTileTexture(): THREE.CanvasTexture {
  return canvas(128, (ctx, size) => {
    const rand = noise(5)
    ctx.fillStyle = '#2b3036'
    ctx.fillRect(0, 0, size, size)
    for (let x = 0; x < size; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0)
      g.addColorStop(0, '#23272c')
      g.addColorStop(0.45, '#59616a')
      g.addColorStop(1, '#272b31')
      ctx.fillStyle = g
      ctx.fillRect(x, 0, 16, size)
      for (let y = 0; y < size; y += 21.33) {
        ctx.fillStyle = `rgba(10,12,16,${0.45 + rand() * 0.2})`
        ctx.fillRect(x, y, 16, 3)
      }
    }
    speckle(ctx, size, 200, rand, 'rgba(200,210,220,0.08)', 'rgba(0,0,0,0.15)', 2)
  })
}

/** Bridge asphalt with one dash period baked in. Covers the full road width. */
export function asphaltTexture(): THREE.CanvasTexture {
  return canvas(512, (ctx, size) => {
    const rand = noise(7)
    ctx.fillStyle = '#55555a'
    ctx.fillRect(0, 0, size, size)
    for (const u of [0.25, 0.5, 0.75]) {
      for (const o of [-0.06, 0.06]) {
        ctx.fillStyle = 'rgba(25,25,28,0.16)'
        ctx.fillRect((u + o) * size - 12, 0, 24, size)
      }
    }
    speckle(ctx, size, 9000, rand, 'rgba(210,210,205,0.16)', 'rgba(10,10,12,0.22)', 2)
    ctx.strokeStyle = 'rgba(20,20,22,0.5)'
    ctx.lineWidth = 2
    for (let i = 0; i < 4; i++) {
      let x = rand() * size
      let y = 60 + rand() * 380
      ctx.beginPath()
      ctx.moveTo(x, y)
      for (let k = 0; k < 6; k++) {
        x += rand() * 24 - 8
        y += rand() * 14 - 7
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(240,236,222,0.85)'
    for (const u of [0.375, 0.625]) ctx.fillRect(u * size - 4, 60, 8, 230)
    ctx.fillStyle = 'rgba(232,180,50,0.85)'
    ctx.fillRect(0.07 * size, 0, 8, size)
    ctx.fillRect(0.93 * size - 8, 0, 8, size)
    ctx.fillStyle = '#2e3034'
    ctx.fillRect(0, 0, size, 5)
  })
}

/** Riveted, flanged steel plate for the bridge truss. */
export function trussTexture(): THREE.CanvasTexture {
  return canvas(128, (ctx, size) => {
    const rand = noise(3)
    ctx.fillStyle = '#8f9aa6'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#5c6672'
    ctx.fillRect(0, 0, 18, size)
    ctx.fillRect(size - 18, 0, 18, size)
    ctx.fillStyle = 'rgba(230,236,242,0.6)'
    ctx.fillRect(18, 0, 4, size)
    ctx.strokeStyle = 'rgba(50,58,68,0.7)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(26, 0)
    ctx.lineTo(size - 26, 64)
    ctx.lineTo(26, size)
    ctx.stroke()
    for (let y = 10; y < size; y += 21) {
      for (const x of [9, size - 9]) {
        ctx.fillStyle = '#c9d0d6'
        ctx.beginPath()
        ctx.arc(x, y, 3.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    speckle(ctx, size, 160, rand, 'rgba(255,255,255,0.08)', 'rgba(90,60,40,0.14)', 4)
  })
}

/** Plaque for a 牌坊 gateway. */
export function plaqueTexture(title: string): THREE.CanvasTexture {
  return panel(256, 96, (ctx) => {
    ctx.fillStyle = '#1f3350'
    ctx.fillRect(0, 0, 256, 96)
    ctx.strokeStyle = '#e6b84a'
    ctx.lineWidth = 8
    ctx.strokeRect(6, 6, 244, 84)
    ctx.fillStyle = '#f2c75c'
    ctx.font = 'bold 52px "WenQuanYi Micro Hei", "Noto Serif SC", serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, 128, 52)
  }, false)
}

/** Large direction board for a corner. `right` points along canvas +X. */
export function turnSignTexture(right: boolean): THREE.CanvasTexture {
  return panel(512, 128, (ctx) => {
    ctx.fillStyle = '#8e1a14'
    ctx.fillRect(0, 0, 512, 128)
    ctx.strokeStyle = '#ffd35a'
    ctx.lineWidth = 8
    ctx.strokeRect(6, 6, 500, 116)
    if (!right) {
      ctx.translate(512, 0)
      ctx.scale(-1, 1)
    }
    ctx.strokeStyle = '#ffd35a'
    ctx.lineWidth = 20
    ctx.lineJoin = 'miter'
    ctx.lineCap = 'square'
    for (let i = 0; i < 5; i++) {
      const x = 62 + i * 92
      ctx.beginPath()
      ctx.moveTo(x, 30)
      ctx.lineTo(x + 38, 64)
      ctx.lineTo(x, 98)
      ctx.stroke()
    }
  }, false)
}

/** Road marking arrow, pointing along canvas +X or -X. */
export function turnDecalTexture(right: boolean): THREE.CanvasTexture {
  return panel(256, 256, (ctx) => {
    if (!right) {
      ctx.translate(256, 0)
      ctx.scale(-1, 1)
    }
    ctx.beginPath()
    ctx.moveTo(70, 236)
    ctx.lineTo(70, 86)
    ctx.lineTo(150, 86)
    ctx.lineTo(150, 36)
    ctx.lineTo(232, 112)
    ctx.lineTo(150, 188)
    ctx.lineTo(150, 138)
    ctx.lineTo(122, 138)
    ctx.lineTo(122, 236)
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.lineWidth = 12
    ctx.strokeStyle = 'rgba(90,30,10,0.8)'
    ctx.stroke()
    ctx.fillStyle = '#ffcf4a'
    ctx.fill()
  }, false)
}
