import * as THREE from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { diffuseColor, Fn, float, max, min, mix, positionWorld, screenCoordinate, screenUV, select, smoothstep, sRGBTransferEOTF, texture, uniform, vec2, vec3, vogelDiskSample } from 'three/tsl'
import { BACKDROP, COLOUR, EDGE, EXPOSURE, KEY, LENS, mirrored, RIM, rigTurn, ROOM, SHADOW, SLACK, TOE, towards, WINDOWS, type Lamp } from './light.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

export interface Stage {
  renderer: THREE.WebGPURenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  rig: {
    /** holds the light where it is in the room, for films */
    lock(on: boolean): void
    /** puts the key at the camera's left again, at once, or `further` degrees round from there */
    face(further?: number): void
  }
  /** how many pixels are covered below and above: a person stands in the middle of what is free */
  cover(below: number, above?: number): void
  /** the studio floor, whose material also suits other shapes, and how high the ground lies at a point where it is not flat */
  floor: { mesh: THREE.Mesh; height: (x: number, z: number) => number }
  /** milliseconds of the last frame's update and render, on the CPU */
  stats: { frameMs: number; drawCalls: number; triangles: number }
  /** called every frame with the time and step in seconds; returns a function that removes it */
  onFrame(update: (time: number, delta: number) => void): () => void
  /**
   * Shows `height` metres of the world around a point. The first call, and the first after `reframe`, sets the camera, at `azimuth` until a hand has turned it;
   * any other only glides to the new point and keeps the angle and distance the visitor chose.
   */
  look(target: [number, number, number], height: number, azimuth?: number): void
  /** looks at another height of the world, from the same side and as near as the hand has brought it */
  follow(y: number, height: number): void
  /** another tab or another person: the next `look` or `follow` sets the camera */
  reframe(): void
  /** stops drawing and gives back all it made; what others put in the scene is theirs to give back */
  dispose(): void
}

export interface StageOptions {
  /** force the WebGL 2 backend (?gl=1) */
  forceWebGL?: boolean
  /** freeze the clock at this many seconds (?t=) */
  time?: number
  /** share of the readings that make the edge of a shadow soft, 1 all of them: less is cheaper and grainier */
  softness?: number
}

export function stageOptionsFromUrl(search: string): StageOptions {
  const query = new URLSearchParams(search)
  const t = query.get('t')
  return { forceWebGL: query.get('gl') === '1', time: t === null ? undefined : Number(t) }
}

const RAD = Math.PI / 180
const OURS = 101 as THREE.ToneMapping

/** Khronos Neutral, which keeps the colour of skin, with a share of its toe, so that black hair keeps its form. */
const curve = Fn(([color, exposure]: [V3, F]) => {
  const all = color.mul(exposure).max(0)
  const lit = mix(vec3(all.dot(vec3(0.2126, 0.7152, 0.0722))), all, COLOUR).toVar()
  const low = min(lit.r, min(lit.g, lit.b))
  const c = lit.sub(select(low.lessThan(0.08), low.sub(low.mul(low).mul(6.25)), float(0.04)).mul(TOE)).toVar()
  const start = 0.76, rest = 1 - start
  const peak = max(c.r, max(c.g, c.b)).toVar()
  const top = float(1).sub(float(rest * rest).div(peak.add(rest - start)))
  return select(peak.lessThan(start), c, mix(vec3(top), c.mul(top.div(peak)), float(1).div(peak.sub(top).mul(0.15).add(1))))
})

/** What light gives this colour on the screen: the curve backwards, for colours below its shoulder. */
function before(shown: V3): V3 {
  const low = min(shown.r, min(shown.g, shown.b))
  const dark = TOE ? low.mul(25 * TOE).add((1 - TOE) ** 2).sqrt().sub(1 - TOE).div(12.5 * TOE) : low
  const lit = shown.add(select(low.lessThan(0.08 - 0.04 * TOE), dark.sub(low), float(0.04 * TOE))) as V3
  return mix(vec3(lit.dot(vec3(0.2126, 0.7152, 0.0722))), lit, 1 / COLOUR).div(EXPOSURE) as V3
}

/** The share of the picture that nothing covers. */
const open = uniform(1)

function backdrop(): V3 {
  const shown = (hex: string) => {
    const c = new THREE.Color(hex).convertLinearToSRGB()
    return vec3(c.r, c.g, c.b)
  }
  const free = vec2(1, open), away = screenUV.div(free).sub(vec2(...BACKDROP.at)).div(vec2(...BACKDROP.reach)).length()
  return before(sRGBTransferEOTF(mix(shown(BACKDROP.middle), shown(BACKDROP.corner), smoothstep(0, 1, away))) as V3)
}

/** The room of the studio, walls and bright windows, turned into the light that comes from everywhere. Its `texture` is for `scene.environment`; call its `dispose` when the scene ends. */
export function room(renderer: THREE.WebGPURenderer): THREE.RenderTarget {
  const scene = new THREE.Scene()
  const tint = (hex: number, radiance: number) => vec3(...new THREE.Color(hex).toArray()).mul(radiance)
  for (const w of WINDOWS) {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    material.colorNode = tint(w.color, w.radiance)
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(...w.size), material)
    pane.position.set(...towards(w)).multiplyScalar(w.away)
    pane.lookAt(0, 0, 0)
    scene.add(pane)
  }
  const walls = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide })
  const up = positionWorld.y.div(12), wall = tint(ROOM.wall, ROOM.radiance)
  walls.colorNode = mix(mix(tint(ROOM.floor, ROOM.radiance), wall, smoothstep(-0.5, 0, up)), tint(ROOM.sky, ROOM.radiance), smoothstep(0, 0.7, up))
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(12, 48, 32), walls))
  const generator = new THREE.PMREMGenerator(renderer), light = generator.fromScene(scene, 0.02)
  generator.dispose()
  scene.traverse((o) => { if (o instanceof THREE.Mesh) (o.geometry.dispose(), o.material.dispose()) })
  return light
}

/** Metres from side to side and from near to far of what the shadow map holds. */
const span = uniform(1), NEAR = 1, FAR = 12

/** A square of numbers from 0 to 1 in which near ones differ most: grain without lines. Each next number goes where the earlier ones are furthest. */
const GRAIN = 48
function grain(): THREE.DataTexture {
  const many = GRAIN * GRAIN, value = new Float32Array(many), full = Float32Array.from({ length: many }, (_, i) => { const v = Math.sin((i + 1) * 12.9898) * 43758.5453; return (v - Math.floor(v)) * 1e-3 })
  for (let n = 0; n < many; n++) {
    let at = 0
    for (let i = 1; i < many; i++) if (full[i] < full[at]) at = i
    value[at] = (n + 0.5) / many
    const x = at % GRAIN, y = (at - x) / GRAIN
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) full[((y + j + GRAIN) % GRAIN) * GRAIN + ((x + i + GRAIN) % GRAIN)] += Math.exp(-(i * i + j * j) / 7.2)
    full[at] = Infinity
  }
  const map = new THREE.DataTexture(Uint8Array.from(value, (v) => v * 256), GRAIN, GRAIN, THREE.RedFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.needsUpdate = true
  return map
}

/**
 * The shadow of a window. Every layer of `EDGE` counts only what stands between its own distance and that of the next,
 * so no place is counted twice and a wide edge never finds the skin it falls on.
 * The four pixels of a square read a quarter of a step apart and share the mean, so each shows four times the readings it pays for.
 */
const windowShadow = (share: number, noise: THREE.Texture) => Fn(({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: V3 }) => {
  const pixel = screenCoordinate.xy.floor(), odd = pixel.mod(2).toVar()
  const own = texture(noise, pixel.div(2).floor().add(0.5).div(GRAIN)).level(float(0)).x.add(odd.x.mul(0.25)).add(odd.y.mul(0.5)).fract().toVar(), spin = own.mul(2 * Math.PI)
  // where one layer ends and the next begins lies elsewhere for every reading, or a line of light would show there
  const about = (t: number) => own.add(t * 0.618).fract().mul(1.2).add(0.4)
  const dark = EDGE.reduce<F>((sum, { from, wide, taps: all }, i) => {
    const next = EDGE[i + 1], taps = Math.max(3, Math.round(all * share))
    for (let t = 0; t < taps; t++) {
      const at = shadowCoord.xy.add(vogelDiskSample(t, taps, spin).mul(wide).div(span))
      const lit = (away: number) => texture(depthTexture, at).compare(shadowCoord.z.sub(about(t).mul(away / (FAR - NEAR)))) as unknown as F
      sum = sum.add((next ? lit(next.from) : float(1)).sub(lit(from)).div(taps)) as F
    }
    return sum
  }, float(0) as F).toVar()
  const half = float(0.5).sub(odd)
  return dark.add(dark.dFdx().mul(odd.x.dFdx()).mul(half.x)).add(dark.dFdy().mul(odd.y.dFdy()).mul(half.y)).oneMinus().clamp(0, 1)
})

export interface Lamps {
  /** The bright lamp, the one with a shadow. */
  key: THREE.DirectionalLight
  /** The lamp from behind, without a shadow. */
  rim: THREE.DirectionalLight
  /** Says how much of the world the shadow holds: a head, a person or a group, and half its width in meters where that is not enough. */
  hold(what: 'head' | 'person' | 'group', half?: number): void
  /** Puts both lamps around `target`, turned by `turn` radians. Give `scene.environmentRotation.y` the same number, and the room turns with them. */
  aim(target: THREE.Vector3, turn?: number): void
  /** Takes both lamps out of the scene and gives back what they made. */
  dispose(): void
}

/** Adds the two lamps of the studio to `scene`. Call `hold` and `aim` once before the first picture. A `softness` below 1 draws the edge of the shadow with less work and more grain. */
export function lamps(scene: THREE.Object3D, softness = 1): Lamps {
  const lamp = (l: Lamp) => {
    const light = new THREE.DirectionalLight(l.color, l.intensity)
    scene.add(light, light.target)
    return light
  }
  // Views take the first directional light for the key.
  const key = lamp(KEY), rim = lamp(RIM), noise = grain(), { shadow } = key
  mirrored.set(key, true).set(rim, false)
  key.castShadow = true
  shadow.mapSize.set(2048, 2048)
  shadow.camera.near = NEAR
  shadow.camera.far = FAR
  shadow.filterNode = windowShadow(softness, noise) as unknown as typeof shadow.filterNode
  return {
    key,
    rim,
    hold(what, least = 0) {
      const box = SHADOW[what], half = Math.max(box.half, least), view = shadow.camera
      view.left = view.bottom = -half
      view.right = view.top = half
      view.updateProjectionMatrix()
      shadow.normalBias = box.offset
      shadow.bias = box.bias
      span.value = 2 * half
    },
    aim(target, turn = 0) {
      rigTurn.value = turn
      for (const [light, l] of [[key, KEY], [rim, RIM]] as const) {
        light.target.position.copy(target)
        light.position.set(...towards({ turn: l.turn + turn / RAD, up: l.up })).multiplyScalar(6).add(target)
      }
    },
    dispose() {
      for (const light of [key, rim]) {
        light.removeFromParent()
        light.target.removeFromParent()
        light.dispose()
      }
      noise.dispose()
    },
  }
}

/** How dark the shadow of the lamp lies on the floor, how far from a sole it has mostly gone, and the dark under a foot that stands on it. */
const CAST = 0.6, REACH = 0.42, UNDER = 0.85, SPOTS = 12

/** The floor has no colour: the backdrop shows through it, darker where the light is kept out. */
class GroundModel extends THREE.LightingModel {
  shadow = float(1).toVar()
  open: F
  cast: F
  constructor(open: F, cast: F) {
    super()
    this.open = open
    this.cast = cast
  }
  direct({ lightNode }: Parameters<THREE.LightingModel['direct']>[0]) {
    const { shadowNode } = lightNode as unknown as { shadowNode: F | null }
    if (shadowNode) this.shadow.mulAssign(shadowNode)
  }
  finish(builder: THREE.NodeBuilder) {
    const { outgoingLight } = builder.context as { outgoingLight: V3 }
    const lit = this.shadow.oneMinus().mul(this.cast).oneMinus().mul(this.open)
    diffuseColor.a.mulAssign(lit.oneMinus())
    outgoingLight.assign(vec3(0))
  }
}
class GroundMaterial extends THREE.ShadowNodeMaterial {
  spots = Array.from({ length: SPOTS }, () => uniform(new THREE.Vector4(0, 0, 1, 0)))
  setupLightingModel() {
    // x, z, radius and strength of each heel and ball
    const open = this.spots.reduce<F>((left, s) => {
      const far = positionWorld.xz.sub(s.xy).div(s.z)
      return left.mul(far.dot(far).negate().exp().mul(s.w).oneMinus()) as F
    }, float(1) as F)
    // the eye stays on the person: the shadow is spent before it leaves the picture
    const near = this.spots.reduce<F>((least, s) => least.min(positionWorld.xz.distance(s.xy)) as F, float(100) as F).div(REACH)
    return new GroundModel(open, near.mul(near).negate().exp().mul(CAST) as F) as unknown as ReturnType<THREE.ShadowNodeMaterial['setupLightingModel']>
  }
}

interface Sole { bone: THREE.Bone; under: THREE.Vector3; radius: number }
/** Where the heels and balls of the feet of everybody on the stage touch the floor, read from their bones. */
function feet(scene: THREE.Scene, spots: GroundMaterial['spots'], floor: Stage['floor']): () => void {
  const known = new WeakMap<THREE.Skeleton, Sole[]>(), rest = new THREE.Matrix4(), at = new THREE.Vector3()
  const solesOf = (skeleton: THREE.Skeleton) => {
    let soles = known.get(skeleton)
    if (soles) return soles
    soles = ['foot_l', 'ball_l', 'foot_r', 'ball_r'].flatMap((name) => {
      const i = skeleton.bones.findIndex((b) => b.name === name)
      if (i < 0) return []
      const height = at.setFromMatrixPosition(rest.copy(skeleton.boneInverses[i]).invert()).y, heel = name.startsWith('foot')
      return [{ bone: skeleton.bones[i], under: new THREE.Vector3(0, -height, heel ? -0.03 : 0.01), radius: heel ? 0.05 : 0.06 }]
    })
    known.set(skeleton, soles)
    return soles
  }
  return () => {
    let n = 0
    const seen = new Set<THREE.Bone>()
    const visit = (o: THREE.Object3D) => {
      if (n === SPOTS || !o.visible || (o as THREE.Bone).isBone) return
      if (o instanceof THREE.SkinnedMesh && !seen.has(o.skeleton.bones[0])) {
        // clothes hang on the bones of the body that stands before them
        seen.add(o.skeleton.bones[0])
        for (const { bone, under, radius } of solesOf(o.skeleton)) {
          if (n === SPOTS) break
          at.copy(under).applyMatrix4(bone.matrixWorld)
          // gone when the sole is 10 cm up, and wider and softer on the way
          const up = Math.min(1, Math.max(0, (at.y - floor.height(at.x, at.z)) / 0.1))
          spots[n++].value.set(at.x, at.z, radius * (1 + up), UNDER * (1 - up) ** 2)
        }
      }
      o.children.forEach(visit)
    }
    visit(scene)
    // without bones the middle of the stage is the best guess
    while (n < SPOTS) spots[n].value.set(n ? 1000 : 0, 0, 1, 0), n++
  }
}

type Framing = 'face' | 'person' | 'group'
const framingOf = (height: number): Framing => (height < 0.8 ? 'face' : height < 2.7 ? 'person' : 'group')

export async function createStage(canvas: HTMLCanvasElement, options: StageOptions = {}): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: options.forceWebGL })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  ;(renderer.library as unknown as { addToneMapping(fn: unknown, id: number): void }).addToneMapping(curve, OURS)
  renderer.toneMapping = OURS
  renderer.toneMappingExposure = EXPOSURE
  renderer.dithering = true
  renderer.shadowMap.enabled = true
  await renderer.init().catch((why) => {
    // three.js only stumbles over what is not there
    throw navigator.gpu || document.createElement('canvas').getContext('webgl2') ? why : new Error('This browser has neither WebGPU nor WebGL 2.', { cause: why })
  })

  const scene = new THREE.Scene()
  scene.backgroundNode = backdrop()
  const surround = room(renderer), light = lamps(scene, options.softness)
  scene.environment = surround.texture

  const ground = new GroundMaterial()
  ground.opacityNode = smoothstep(4, 2, positionWorld.xz.length())
  ground.depthWrite = false
  // The walking view finds the floor by this shape.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 64), ground), floor: Stage['floor'] = { mesh: disc, height: () => 0 }
  disc.rotation.x = -Math.PI / 2
  disc.receiveShadow = true
  scene.add(disc)
  const stand = feet(scene, ground.spots, floor)

  const camera = new THREE.PerspectiveCamera(LENS.person, 1, 0.05, 60)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 0.4
  controls.maxPolarAngle = Math.PI * 0.53
  // from the first touch on the side belongs to the visitor, on every tab and for every person
  let turned = false
  controls.addEventListener('start', () => void (turned = true))

  const frozen = options.time !== undefined
  let shown = 2.05, fresh = true, side = 20
  const goal = new THREE.Vector3(0, 0.9, 0), step = new THREE.Vector3()
  // a narrow screen must still fit a person's width, about half of the height asked for
  let covered = 0, topped = 0, free = 1
  const fit = () => {
    const distance = Math.max(shown / free, (shown * 0.5) / camera.aspect) / (2 * Math.tan((camera.fov * RAD) / 2))
    // a small screen shows somebody tall from further away than a finger may pull the camera elsewhere
    controls.maxDistance = Math.max(16, distance)
    return distance
  }
  const frame = (azimuth: number) => {
    const kind = framingOf(shown), a = azimuth * RAD
    camera.fov = LENS[kind]
    camera.updateProjectionMatrix()
    // head and shoulders need more than a head
    light.hold(kind === 'face' ? 'head' : kind, kind === 'face' ? shown * 0.62 : 0)
    const distance = fit()
    controls.target.copy(goal)
    camera.position.set(goal.x + Math.sin(a) * distance, goal.y + distance * 0.07, goal.z + Math.cos(a) * distance)
    controls.update()
    face()
  }

  // ---- the light belongs to the picture
  let locked = false, turn = 0
  const place = () => {
    scene.environmentRotation.y = turn
    light.aim(controls.target, turn)
  }
  const face = (further = 0) => {
    if (!locked) turn = controls.getAzimuthalAngle() + further * RAD
    place()
  }
  const trail = (seconds: number) => {
    if (!locked) {
      const off = THREE.MathUtils.euclideanModulo(controls.getAzimuthalAngle() - turn + Math.PI, 2 * Math.PI) - Math.PI
      const beyond = Math.sign(off) * Math.max(0, Math.abs(off) - SLACK * RAD)
      turn += beyond * (1 - Math.exp(-4 * seconds))
    }
    place()
  }

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    const was = fit()
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    open.value = 1 - Math.min(covered / h, 0.8)
    free = Math.max(0.2, open.value - topped / h)
    camera.setViewOffset(w, h, 0, ((1 - open.value) * h - topped) / 2, w, h)
    // as much of the person as before, from the same side
    camera.position.sub(controls.target).multiplyScalar(fit() / was).add(controls.target)
  }
  camera.position.set(0, 0.9, 8)
  controls.target.copy(goal)
  const watch = new ResizeObserver(resize)
  watch.observe(canvas)
  resize()
  frame(20)

  const updates = new Set<(time: number, delta: number) => void>()
  const stats = { frameMs: 0, drawCalls: 0, triangles: 0 }
  const timer = new THREE.Timer()
  timer.connect(document)
  let frames = 0
  renderer.setAnimationLoop((now) => {
    const start = performance.now()
    timer.update(now)
    const passed = THREE.MathUtils.clamp(timer.getDelta(), 0, 1 / 20)
    const delta = frozen ? 0 : passed
    const time = frozen ? options.time! : timer.getElapsed()
    for (const update of updates) update(time, delta)
    // a person who grew: the camera rises with the face, half a second long
    step.copy(goal).sub(controls.target).multiplyScalar(frozen ? 1 : 1 - Math.exp(-8 * passed))
    controls.target.add(step)
    camera.position.add(step)
    controls.update()
    trail(passed)
    stand()
    renderer.render(scene, camera)
    stats.frameMs += (performance.now() - start - stats.frameMs) * 0.05
    stats.drawCalls = renderer.info.render.drawCalls
    stats.triangles = renderer.info.render.triangles
    if (++frames === 4) (window as unknown as { READY: boolean }).READY = true
  })

  const stage: Stage = {
    renderer,
    scene,
    camera,
    controls,
    stats,
    floor,
    cover(below, above = 0) {
      if (below === covered && above === topped) return
      covered = below
      topped = above
      resize()
    },
    rig: { lock: (on) => void (locked = on), face },
    onFrame(update) {
      updates.add(update)
      return () => updates.delete(update)
    },
    look(target, height, azimuth = 20) {
      goal.set(...target)
      if (!fresh) return
      fresh = false
      shown = height
      frame((side = turned ? controls.getAzimuthalAngle() / RAD : azimuth))
    },
    follow(y, height) {
      if (fresh) return stage.look([goal.x, y, goal.z], height, side)
      const was = fit()
      shown = height
      camera.position.sub(controls.target).multiplyScalar(fit() / was)
      goal.y = controls.target.y = y
      camera.position.add(controls.target)
    },
    reframe: () => void (fresh = true),
    dispose() {
      renderer.setAnimationLoop(null)
      watch.disconnect()
      timer.dispose()
      controls.dispose()
      disc.removeFromParent()
      disc.geometry.dispose()
      ground.dispose()
      light.dispose()
      surround.dispose()
      renderer.dispose()
    },
  }
  return stage
}
