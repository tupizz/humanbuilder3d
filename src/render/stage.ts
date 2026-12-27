import * as THREE from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { color, mix, smoothstep, uv, vec2 } from 'three/tsl'

export interface Stage {
  renderer: THREE.WebGPURenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  /** milliseconds of the last frame's update and render, on the CPU */
  stats: { frameMs: number; drawCalls: number; triangles: number }
  /** called every frame with the time and step in seconds; returns a function that removes it */
  onFrame(update: (time: number, delta: number) => void): () => void
  /** frames the camera on a point, showing `height` metres of the world */
  look(target: [number, number, number], height: number, azimuth?: number): void
  /** looks at another height of the world, from the same side and as near as the hand has brought it */
  follow(y: number, height: number): void
}

export interface StageOptions {
  /** force the WebGL 2 backend (?gl=1) */
  forceWebGL?: boolean
  /** freeze the clock at this many seconds (?t=) */
  time?: number
}

export function stageOptionsFromUrl(search: string): StageOptions {
  const query = new URLSearchParams(search)
  const t = query.get('t')
  return { forceWebGL: query.get('gl') === '1', time: t === null ? undefined : Number(t) }
}

/** A studio made in code: sky gradient and soft boxes, turned into the environment light. */
function studio(renderer: THREE.WebGPURenderer): THREE.Texture {
  const scene = new THREE.Scene()
  const panel = (w: number, h: number, position: [number, number, number], intensity: number, tint: number) => {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    material.colorNode = color(tint).mul(intensity)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
    mesh.position.set(...position)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide })
  sky.colorNode = mix(color(0x4a4540), color(0xaab4c4), smoothstep(0.35, 0.8, uv().y)).mul(0.55)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(12, 32, 16), sky))
  panel(5, 5, [-4, 4, 4], 3.2, 0xfff2e4)
  panel(3, 6, [6, 1.5, 0], 1.1, 0xdfe8ff)
  panel(6, 2, [0, 4, -6], 2.0, 0xffffff)
  return new THREE.PMREMGenerator(renderer).fromScene(scene, 0.02).texture
}

export async function createStage(canvas: HTMLCanvasElement, options: StageOptions = {}): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: options.forceWebGL })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.shadowMap.enabled = true
  await renderer.init()

  const scene = new THREE.Scene()
  const background = 0xb9b6b1
  scene.background = new THREE.Color(background)
  scene.environment = studio(renderer)
  scene.environmentIntensity = 0.85

  const key = new THREE.DirectionalLight(0xfff1e0, 2.4)
  key.position.set(-2.2, 4.2, 2.8)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = key.shadow.camera.bottom = -1.6
  key.shadow.camera.right = key.shadow.camera.top = 1.6
  key.shadow.camera.near = 1
  key.shadow.camera.far = 10
  key.shadow.radius = 4
  key.shadow.bias = -0.0002
  key.shadow.normalBias = 0.012
  key.target.position.set(0, 0.9, 0)
  scene.add(key, key.target)

  const floorMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 })
  floorMaterial.colorNode = color(0x8f8b85)
  floorMaterial.transparent = true
  floorMaterial.opacityNode = smoothstep(0.5, 0.18, uv().sub(vec2(0.5)).length())
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), floorMaterial)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 0.4
  controls.maxDistance = 9
  controls.maxPolarAngle = Math.PI * 0.53

  let framed: { target: [number, number, number]; height: number; azimuth: number } = { target: [0, 0.9, 0], height: 2.05, azimuth: 20 }
  const frame = () => {
    const half = Math.tan((camera.fov * Math.PI) / 360)
    // a narrow screen must still fit a person's width, about half of the height asked for
    const distance = Math.max(framed.height / (2 * half), (framed.height * 0.5) / (2 * half * camera.aspect))
    const a = (framed.azimuth * Math.PI) / 180
    controls.target.set(...framed.target)
    camera.position.set(framed.target[0] + Math.sin(a) * distance, framed.target[1] + distance * 0.07, framed.target[2] + Math.cos(a) * distance)
    controls.update()
  }

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    frame()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()

  const updates = new Set<(time: number, delta: number) => void>()
  const stats = { frameMs: 0, drawCalls: 0, triangles: 0 }
  const timer = new THREE.Timer()
  timer.connect(document)
  let frames = 0
  renderer.setAnimationLoop((now) => {
    const start = performance.now()
    timer.update(now)
    const frozen = options.time !== undefined
    const delta = frozen ? 0 : Math.min(timer.getDelta(), 1 / 20)
    const time = frozen ? options.time! : timer.getElapsed()
    for (const update of updates) update(time, delta)
    controls.update()
    renderer.render(scene, camera)
    stats.frameMs += (performance.now() - start - stats.frameMs) * 0.05
    stats.drawCalls = renderer.info.render.drawCalls
    stats.triangles = renderer.info.render.triangles
    if (++frames === 4) (window as unknown as { READY: boolean }).READY = true
  })

  return {
    renderer,
    scene,
    camera,
    controls,
    stats,
    onFrame(update) {
      updates.add(update)
      return () => updates.delete(update)
    },
    follow(y, height) {
      const nearer = height / framed.height, [x, , z] = framed.target
      framed = { ...framed, target: [x, y, z], height }
      camera.position.sub(controls.target).multiplyScalar(nearer)
      controls.target.y = y
      camera.position.add(controls.target)
    },
    look(target, height, azimuth = framed.azimuth) {
      framed = { target, height, azimuth }
      frame()
    },
  }
}
