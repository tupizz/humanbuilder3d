/** Three's own lights with their shadows as they come, on people whose materials read the shadow a little off their skin, or not. */
import * as THREE from 'three/webgpu'
import { cameraViewMatrix, float, Fn, modelViewMatrix, normalWorldGeometry, positionWorld, tangentLocal, uniform, varying, vec4 } from 'three/tsl'
import { createStudio, People } from 'humanbuilder3d/three'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>
const query = new URLSearchParams(location.search), kind = query.get('light') ?? 'directional', canvas = document.querySelector('canvas')!

/** Texels of the shadow map that a point stands off its own surface. */
const texels = uniform(Number(query.get('texels') ?? 2))
/** The most, in metres. */
const MOST = 0.06
/**
 * How far off its surface a point must read the shadow so as not to find itself there: some texels of the coarsest map that falls on it.
 * What the light brings as `normalBias` counts, so a light that was set with care changes nothing.
 */
const clear = (out: V3) => Fn((builder: THREE.NodeBuilder) => {
  const lights = (builder as unknown as { lightsNode: { getLights(): THREE.Light[] } }).lightsNode.getLights()
  let far = float(0) as F
  for (const light of lights) {
    const { shadow } = light as THREE.DirectionalLight
    if (!light.castShadow || !shadow) continue
    // metres a texel covers, for a lamp one metre away from it
    const texel = uniform(0).onRenderUpdate(() => 2 / (shadow.camera.projectionMatrix.elements[5] || 1) / shadow.mapSize.y), had = uniform(0).onRenderUpdate(() => shadow.normalBias)
    const at = uniform(new THREE.Vector3()).onRenderUpdate((_, self) => void self.value.setFromMatrixPosition(light.matrixWorld))
    const size = (shadow.camera as THREE.Camera & { isOrthographicCamera?: boolean }).isOrthographicCamera ? texel : texel.mul(positionWorld.distance(at))
    far = far.max(size.mul(texels).sub(had)) as F
  }
  return positionWorld.add(out.mul(far.clamp(0, MOST)))
})() as unknown as V3

let renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera
if (kind === 'studio') {
  const studio = await createStudio(canvas)
  ;({ renderer, scene, camera } = studio)
} else {
  renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: query.has('webgl') })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.setPixelRatio(devicePixelRatio)
  renderer.setSize(innerWidth, innerHeight, false)
  await renderer.init()
  scene = new THREE.Scene()
  scene.background = new THREE.Color('#d9d6d0')
  camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 50)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#b9b4ab', roughness: 1 }))
  floor.receiveShadow = true
  // `several`: one of each, from three sides, all with their shadow
  if (kind === 'several') for (const [other, x] of [[new THREE.SpotLight('#fff', 30), -2.5], [new THREE.PointLight('#fff', 20), 0.3]] as const) {
    other.position.set(x, 3.5, 3)
    other.castShadow = true
    scene.add(other)
    if (other instanceof THREE.SpotLight) scene.add(other.target)
  }
  const light = kind === 'spot' ? new THREE.SpotLight('#fff', 60) : kind === 'point' ? new THREE.PointLight('#fff', 60) : new THREE.DirectionalLight('#fff', kind === 'several' ? 1.5 : 3)
  light.position.set(2, 4, 3)
  light.castShadow = true
  if (query.has('truth')) {
    // the shadow as it should be: a fine map drawn close round the person
    light.shadow.mapSize.set(4096, 4096)
    light.shadow.normalBias = 0.003
    if (light instanceof THREE.DirectionalLight) Object.assign(light.shadow.camera, { left: -1.2, right: 1.2, top: 1.9, bottom: -1.9 })
    if (light instanceof THREE.SpotLight) light.angle = 0.35
  }
  if (light instanceof THREE.SpotLight || light instanceof THREE.DirectionalLight) light.target.position.set(0, query.has('truth') ? 0.9 : 0, 0)
  scene.add(floor, light, new THREE.HemisphereLight('#fff', '#8a8178', 1.5))
  if (!(light instanceof THREE.PointLight)) scene.add(light.target)
}
const people = await People.create({ renderer })
scene.add(people.object)
const human = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64, age: 34 }), man = await people.add({ seed: 12, sex: 'male', height: 1.82, weight: 90 }, { at: [0.9, 0, 0] })

const materials = new Map<THREE.Material, boolean>()
people.object.traverse((o) => {
  if (!(o instanceof THREE.Mesh) || !o.receiveShadow) return
  for (const m of [o.material].flat() as THREE.Material[]) materials.set(m, o.name.startsWith('hair'))
})
/** Hair keeps the way out of the head as its tangent; its normal runs along the strand. */
const lift = (on: boolean) => {
  for (const [m, isHair] of materials) {
    const outward = isHair ? (cameraViewMatrix.transpose().mul(vec4(varying(modelViewMatrix.mul(vec4(tangentLocal, 0)).xyz), 0)).xyz.normalize() as unknown as V3) : (normalWorldGeometry as unknown as V3)
    ;(m as THREE.NodeMaterial).receivedShadowPositionNode = on ? clear(outward) : null
    m.needsUpdate = true
  }
}
if (!query.has('own')) lift(!query.has('off')) // `own`: the materials as the package brings them
for (let i = 0; i < 60; i++) people.step(1 / 60)
const draw = () => renderer.render(scene, camera)
if (kind !== 'studio') renderer.setAnimationLoop(draw)

const VIEWS: Record<string, [THREE.Vector3Tuple, THREE.Vector3Tuple, number]> = {
  whole: [[0.45, 1.1, 4.6], [0.45, 0.88, 0], 26], neck: [[0.25, 1.42, 1.1], [0, 1.42, 0], 22], feet: [[0.5, 0.5, 1.3], [0, 0.06, 0.05], 26], back: [[-1.2, 1.3, -3], [0.4, 0.95, 0], 28], side: [[2.6, 1.2, 1.4], [0, 1.05, 0], 24],
}
Object.assign(window, {
  S: {
    materials: materials.size, lift, texels, human, man, renderer, three: THREE.REVISION,
    look(name: string) { const [from, at, fov] = VIEWS[name]; camera.position.set(...from); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...at) },
    /** Mean milliseconds that the graphics card needs for a picture, in turns with and without, so that a busy machine is as unfair to both. */
    async cost(rounds: number, frames: number) {
      renderer.setAnimationLoop(null)
      const timer = new (THREE as unknown as { GPUTimer: new (r: THREE.WebGPURenderer) => { begin(): void; end(): Promise<{ delta: number } | null> } }).GPUTimer(renderer)
      const all: Record<'on' | 'off', number[]> = { on: [], off: [] }
      const run = async (n: number) => { const out: number[] = []; for (let i = 0; i < n; i++) { timer.begin(); draw(); out.push((await timer.end())?.delta ?? NaN); await new Promise(requestAnimationFrame) } return out }
      for (let r = 0; r < rounds; r++) for (const on of r % 2 ? [true, false] : [false, true]) { lift(on); await run(12); all[on ? 'on' : 'off'].push(...(await run(frames))) }
      renderer.setAnimationLoop(draw)
      const told = (v: number[]) => { const s = v.toSorted((a, b) => a - b), at = (q: number) => +s[Math.floor(q * (s.length - 1))].toFixed(3); return { n: s.length, p10: at(0.1), median: at(0.5), p90: at(0.9) } }
      return { on: told(all.on), off: told(all.off) }
    },
  },
})
