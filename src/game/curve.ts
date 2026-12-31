import * as THREE from 'three'

/** Shared curved-world uniforms. Collision stays on the flat path; only vertices bend. */
export const curveUniforms = {
  uCurveOrigin: { value: new THREE.Vector3() },
  uCurveForward: { value: new THREE.Vector3(0, 0, 1) },
  uCurveRight: { value: new THREE.Vector3(1, 0, 0) },
  uBend: { value: 0 },
  uDrop: { value: 0.0011 },
  uCurveStart: { value: 10 },
}

const patched = new WeakSet<THREE.Material>()

const CURVE_PARS = `
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform vec3 uCurveRight;
uniform float uBend;
uniform float uDrop;
uniform float uCurveStart;
`

const CURVE_PROJECT = `
vec4 curvedWorldPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
	curvedWorldPosition = batchingMatrix * curvedWorldPosition;
#endif
#ifdef USE_INSTANCING
	curvedWorldPosition = instanceMatrix * curvedWorldPosition;
#endif
curvedWorldPosition = modelMatrix * curvedWorldPosition;
float curveAhead = dot(curvedWorldPosition.xyz - uCurveOrigin, uCurveForward);
float curveSpan = max(0.0, curveAhead - uCurveStart);
float curveAmt = curveSpan * curveSpan;
curvedWorldPosition.xyz += uCurveRight * (uBend * curveAmt);
curvedWorldPosition.y -= uDrop * curveAmt;
vec4 mvPosition = viewMatrix * curvedWorldPosition;
gl_Position = projectionMatrix * mvPosition;
`

function injectCurve(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uCurveOrigin = curveUniforms.uCurveOrigin
  shader.uniforms.uCurveForward = curveUniforms.uCurveForward
  shader.uniforms.uCurveRight = curveUniforms.uCurveRight
  shader.uniforms.uBend = curveUniforms.uBend
  shader.uniforms.uDrop = curveUniforms.uDrop
  shader.uniforms.uCurveStart = curveUniforms.uCurveStart
  if (!shader.vertexShader.includes('uCurveOrigin')) {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${CURVE_PARS}`)
  }
  if (shader.vertexShader.includes('#include <project_vertex>')) {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', CURVE_PROJECT)
  }
}

/** Bends a material in the vertex stage, keeping any existing compile hook. */
export function enableCurve(material: THREE.Material): void {
  if (patched.has(material) || material instanceof THREE.ShaderMaterial) return
  patched.add(material)
  const prevCompile = material.onBeforeCompile.bind(material)
  const prevKey = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile(shader, renderer)
    injectCurve(shader)
  }
  material.customProgramCacheKey = () => `${prevKey()}|wmr-curve`
  material.needsUpdate = true
}

export function patchCurve(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) && !(obj instanceof THREE.InstancedMesh) && !(obj instanceof THREE.Points) && !(obj instanceof THREE.Line)) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const mat of mats) if (mat) enableCurve(mat)
  })
}

export function updateCurve(origin: THREE.Vector3, forward: THREE.Vector3, right: THREE.Vector3, bend: number, drop: number): void {
  curveUniforms.uCurveOrigin.value.copy(origin)
  curveUniforms.uCurveForward.value.copy(forward)
  curveUniforms.uCurveRight.value.copy(right)
  curveUniforms.uBend.value = bend
  curveUniforms.uDrop.value = drop
}
