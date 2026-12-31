import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const TOWER_URL = `${import.meta.env.BASE_URL}models/landmarks/yellow_crane_tower.glb`
export const ARCH_URL = `${import.meta.env.BASE_URL}models/landmarks/hubuxiang_archway.glb`
export const PORTAL_URL = `${import.meta.env.BASE_URL}models/landmarks/wuhan_bridge_portal.glb`
/** Terrain surface sits just under the runway so it never z-fights or covers it. */
export const TERRAIN_Y = -0.12
export const TERRAIN_RADIUS = 260

export interface TowerModel {
  /** Centered on its footprint, base at Y=0. */
  root: THREE.Group
  /** Farthest horizontal reach of the model from its center, in meters. */
  radius: number
}

export interface GateModel {
  /** Centered on the track, opening along local Z, deck or feet at Y=0. */
  root: THREE.Group
  /** Clear opening width after scaling, in meters. */
  opening: number
}

/** Loads the single static Yellow Crane Tower backdrop with a low-cost warm lighting setup. */
export function loadTowerModel(height: number, gltf: GLTF): TowerModel {
  const model = gltf.scene
  let meshes = 0
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    meshes++
    o.castShadow = false
    o.receiveShadow = false
    const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of materials) if (m instanceof THREE.MeshStandardMaterial) addWarmLighting(m)
  })
  const bounds = new THREE.Box3().setFromObject(model)
  const size = bounds.getSize(new THREE.Vector3())
  if (!meshes || bounds.isEmpty() || !(size.y > 0)) throw new Error(`No usable mesh in ${TOWER_URL}`)

  const scale = height / size.y
  const center = bounds.getCenter(new THREE.Vector3())
  model.scale.multiplyScalar(scale)
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)

  // glTF facades face +Z; turn the front back toward the chase camera.
  const facade = new THREE.Group()
  facade.rotation.y = Math.PI
  facade.add(model)
  const root = new THREE.Group()
  root.add(facade)
  root.traverse((o) => {
    o.updateMatrix()
    o.matrixAutoUpdate = false
  })

  let radius = 0
  const v = new THREE.Vector3()
  root.updateMatrixWorld(true)
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const pos = o.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
      radius = Math.max(radius, Math.hypot(v.x, v.z))
    }
  })
  return { root, radius }
}

/**
 * Scales a cross-track gate so `clearWidth` meters fit through the hollow center.
 * `deck` is the model's unscaled deck height; the gate is lowered so that deck sits on the road.
 * Model front is +Z. Callers yaw the gate by PI so that front faces the chase camera.
 */
export function loadGateModel(gltf: GLTF, opening: number, clearWidth: number, deck = 0): GateModel {
  const model = gltf.scene
  let meshes = 0
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    meshes++
    o.castShadow = true
    o.receiveShadow = true
    const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of materials) {
      if (m instanceof THREE.MeshStandardMaterial) {
        if (m.map) m.map.anisotropy = 4
        m.roughness = Math.min(m.roughness, 0.72)
        addGateLighting(m)
      }
    }
  })
  const bounds = new THREE.Box3().setFromObject(model)
  const size = bounds.getSize(new THREE.Vector3())
  if (!meshes || bounds.isEmpty() || !(size.x > 0) || !(opening > 0)) throw new Error('No usable gate mesh')
  const scale = clearWidth / opening
  const center = bounds.getCenter(new THREE.Vector3())
  model.scale.multiplyScalar(scale)
  model.position.set(-center.x * scale, -bounds.min.y * scale - deck * scale, -center.z * scale)
  const root = new THREE.Group()
  root.add(model)
  return { root, opening: opening * scale }
}

/** Soft camera-facing fill so night gates and plaques stay readable without a new scene light. */
function addGateLighting(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float gateFace = saturate( dot( normal, normalize( vViewPosition ) ) * 0.5 + 0.5 );
outgoingLight += diffuseColor.rgb * vec3( 0.42, 0.38, 0.46 ) * ( 0.16 + 0.34 * gateFace );
#include <opaque_fragment>`,
    )
  }
  material.customProgramCacheKey = () => 'gate-fill'
  material.needsUpdate = true
}

/** Flat Snake Hill ground under the track and tower; one draw call. */
export function makeTerrain(): THREE.Mesh {
  const geo = new THREE.CircleGeometry(TERRAIN_RADIUS, 64)
  geo.rotateX(-Math.PI / 2)
  const material = new THREE.MeshLambertMaterial({ color: 0x6f7a42 })
  // A cheap world-anchored tint keeps the ground from looking frozen while the disc follows the runner.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = ( modelMatrix * vec4( position, 1.0 ) ).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float patchA = sin( vGround.x * 0.21 + sin( vGround.y * 0.17 ) * 2.0 ) * sin( vGround.y * 0.23 );
float patchB = sin( vGround.x * 0.71 + vGround.y * 0.53 ) * sin( vGround.y * 0.83 - vGround.x * 0.37 );
float grain = sin( vGround.x * 2.3 + sin( vGround.y * 1.7 ) ) * sin( vGround.y * 2.9 + vGround.x * 1.1 );
diffuseColor.rgb *= ( 0.95 + 0.1 * patchA + 0.05 * patchB + 0.03 * grain ) * mix( vec3( 0.9, 1.04, 0.9 ), vec3( 1.12, 0.98, 0.82 ), patchA * 0.5 + 0.5 );`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, max( smoothstep( fogNear, fogFar, vFogDepth ), smoothstep( 120.0, 230.0, vFogDepth ) ) );
#endif`,
      )
  }
  material.customProgramCacheKey = () => 'hill-terrain'
  const terrain = new THREE.Mesh(geo, material)
  terrain.position.y = TERRAIN_Y
  return terrain
}

/**
 * Bakes a warm, camera-relative key into the tower's own shader. It needs no extra
 * scene light and keeps the visible facade lit on every track heading.
 */
function addWarmLighting(material: THREE.MeshStandardMaterial): void {
  if (material.map) material.map.anisotropy = 4
  material.metalnessMap = null
  material.roughnessMap = null
  material.metalness = 0
  material.roughness = 0.75
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <opaque_fragment>',
        `float towerKey = saturate( dot( normal, normalize( vec3( 0.55, 0.6, 0.65 ) ) ) * 0.5 + 0.5 );
outgoingLight = outgoingLight * 0.8 + diffuseColor.rgb * vec3( 1.0, 0.74, 0.42 ) * ( 0.22 + 0.6 * towerKey * towerKey );
#include <opaque_fragment>`,
      )
      // Thin the haze on the landmark only so it stays crisp from farther away.
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
float towerFog = smoothstep( fogNear, fogFar, vFogDepth ) * 0.25;
gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, towerFog );
#endif`,
      )
  }
  material.customProgramCacheKey = () => 'tower-warm'
  material.needsUpdate = true
}
