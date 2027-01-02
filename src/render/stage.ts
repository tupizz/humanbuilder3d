import * as THREE from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { diffuseColor, Fn, float, If, instanceIndex, Loop, max, min, mix, positionGeometry, positionWorld, screenCoordinate, screenUV, select, smoothstep, sRGBTransferEOTF, texture, uniform, uniformArray, varying, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl'
import { BACKDROP, COLOUR, EDGE, EXPOSURE, KEY, LENS, mirrored, RIM, rigTurn, ROOM, SHADOW, SLACK, TOE, towards, WINDOWS, type Lamp } from './light.ts'
import { refit } from './refit.ts'
import { pixelsPerMeter } from './seen.ts'
import { distanceTo, lensOf, standAt } from './viewpoint.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>
type V4 = THREE.Node<'vec4'>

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
  /** the studio floor, whose material also suits other shapes, and how high the ground lies at a point where it is not flat: a hair above a floor that is solid, so that the dark under the soles is seen on it */
  floor: { mesh: THREE.Mesh; height: (x: number, z: number) => number }
  /** milliseconds of the last frame's update and render, on the CPU */
  stats: { frameMs: number; drawCalls: number; triangles: number }
  /** called every frame with the time and step in seconds; returns a function that removes it */
  onFrame(update: (time: number, delta: number) => void): () => void
  /**
   * Shows `height` metres of the world around a point. The first call, and the first after `reframe`, sets the camera, at `azimuth` until a hand has turned it;
   * any other only glides to the new point and keeps the angle and distance the visitor chose.
   */
  look(target: [number, number, number], height: number, azimuth?: number, width?: number): void
  /** looks at another height of the world, from the same side and as near as the hand has brought it */
  follow(at: number | readonly [number, number, number], height: number, width?: number, moving?: boolean): void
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
const NEAR = 1, FAR = 12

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
 * A material that light travels in says how far red spreads there beyond green, `under`, metres. The same readings then lie further apart, and green and blue count the outer ones less:
 * their edge stays as wide as on any other material and the red one is wider. Where all readings agree the shade has no colour.
 */
const windowShadow = (share: number, noise: THREE.Texture, span: THREE.UniformNode<'float', number>) => Fn(({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: V3 }, builder: THREE.NodeBuilder) => {
  const { under } = builder.material as { under?: number }
  const pixel = screenCoordinate.xy.floor(), odd = pixel.mod(2).toVar()
  const own = texture(noise, pixel.div(2).floor().add(0.5).div(GRAIN)).level(float(0)).x.add(odd.x.mul(0.25)).add(odd.y.mul(0.5)).fract().toVar(), spin = own.mul(2 * Math.PI)
  // where one layer ends and the next begins lies elsewhere for every reading, or a line of light would show there
  const about = (t: number) => own.add(t * 0.618).fract().mul(1.2).add(0.4)
  const dark = EDGE.reduce<F>((sum, { from, wide, taps: all }, i) => {
    const next = EDGE[i + 1], taps = Math.max(3, Math.round(all * share))
    // no further than where green and blue would have to count the outermost reading less than not at all
    const far = under ? Math.min(Math.hypot(wide, 2 * under), wide * Math.sqrt(1.5)) : wide, less = 3 * (1 - (wide / far) ** 2)
    for (let t = 0; t < taps; t++) {
      const at = shadowCoord.xy.add(vogelDiskSample(t, taps, spin).mul(far).div(span))
      const lit = (away: number) => texture(depthTexture, at).compare(shadowCoord.z.sub(about(t).mul(away / (FAR - NEAR)))) as unknown as F
      const part = (next ? lit(next.from) : float(1)).sub(lit(from)).div(taps) as F, still = 1 + less * (1 - (2 * t + 1) / taps)
      sum = sum.add(under ? part.mul(vec3(1, still, still)) as unknown as F : part) as F
    }
    return sum
  }, (under ? vec3(0) : float(0)) as F).toVar()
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
  const span = uniform(1)
  shadow.filterNode = windowShadow(softness, noise, span) as unknown as typeof shadow.filterNode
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
const CAST = 0.6, REACH = 0.42, UNDER = 0.85
/** How many people have both on the floor, the largest in the picture first, and the seconds in which one of them makes room for another. */
const MANY = 10, HANDOVER = 0.3
/** Whoever has them keeps them until somebody is this many times as large. */
const KEEPS = 1.1
/** A heel and a ball for each foot, and how many radii away from one the dark has gone. */
const SPOTS = 4 * MANY, WIDE = 3

/** Where people stand, read by the floor and by the dark under their soles. */
class Spots {
  many = uniform(1, 'int')
  /** x, y, z and radius of each heel and ball */
  at = Array.from({ length: SPOTS }, () => new THREE.Vector4())
  /** its strength, and how much further away than it is the shadow of the lamp takes it to be, square metres */
  how = Array.from({ length: SPOTS }, () => new THREE.Vector4())
  /** how far the floor goes on at that height, to -x, +x, -z and +z */
  edge = Array.from({ length: SPOTS }, () => new THREE.Vector4())
  nodes = { at: uniformArray(this.at, 'vec4'), how: uniformArray(this.how, 'vec4'), edge: uniformArray(this.edge, 'vec4') }
}
/** The floor is whole this far from the middle, and has ended this far, meters. */
const WHOLE = 2, ENDS = 4
/** Where on the floor a point is. A page may turn, move or resize the scene, and the floor, its height and the soles go along: all of them are measured inside it. */
const within = uniform(new THREE.Matrix4()).onRenderUpdate(({ scene }, own) => void own.value.copy(scene!.matrixWorld).invert())
const onFloor = varying(within.mul(vec4(positionWorld, 1)).xz) as unknown as THREE.Node<'vec2'>
/** The floor ends without a line. */
const fading = () => smoothstep(ENDS, WHOLE, onFloor.length())

/** The floor has no colour: the backdrop shows through it, darker where the light is kept out. */
class GroundModel extends THREE.LightingModel {
  shadow = float(1).toVar()
  spots: Spots
  constructor(spots: Spots) {
    super()
    this.spots = spots
  }
  direct({ lightNode }: Parameters<THREE.LightingModel['direct']>[0]) {
    const { shadowNode } = lightNode as unknown as { shadowNode: F | null }
    if (shadowNode) this.shadow.mulAssign(shadowNode)
  }
  finish(builder: THREE.NodeBuilder) {
    const { outgoingLight } = builder.context as { outgoingLight: V3 }
    const { many, nodes: { at, how } } = this.spots
    // the eye stays on the person: the shadow is spent before it leaves the picture. Where the lamp shines nobody has to ask how far they are
    const cast = Fn(() => {
      const most = float(0).toVar()
      If(this.shadow.lessThan(1), () => {
        const least = float(1e4).toVar()
        Loop({ start: 0, end: many, type: 'int' }, ({ i }: { i: THREE.Node<'int'> }) => {
          const off = onFloor.sub((at.element(i) as unknown as V4).xz)
          least.assign(min(least, off.dot(off).add((how.element(i) as unknown as V4).y)))
        })
        most.assign(least.div(REACH * REACH).negate().exp().mul(CAST))
      })
      return most
    })()
    diffuseColor.a.mulAssign(this.shadow.oneMinus().mul(cast))
    outgoingLight.assign(vec3(0))
  }
}
class GroundMaterial extends THREE.ShadowNodeMaterial {
  spots = new Spots()
  setupLightingModel() {
    return new GroundModel(this.spots) as unknown as ReturnType<THREE.ShadowNodeMaterial['setupLightingModel']>
  }
}

/** The dark under every sole: a small square for each, that lies on whatever floor the page has and costs only the pixels around the feet. */
function underfoot({ nodes }: Spots) {
  const square = new THREE.InstancedBufferGeometry(), { index, attributes } = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  square.setIndex(index)
  square.setAttribute('position', attributes.position)
  // three.js starts at Infinity, which WebGPU refuses, and a page may draw before anybody was looked for
  square.instanceCount = 0
  const material = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false })
  const [at, how, edge] = [nodes.at, nodes.how, nodes.edge].map((list) => list.element(instanceIndex) as unknown as V4), { x, z } = positionGeometry
  const off = vec2(select(x.lessThan(0), edge.x.negate(), edge.y), select(z.lessThan(0), edge.z.negate(), edge.w))
  material.positionNode = vec3(at.x.add(off.x), at.y, at.z.add(off.y))
  const far = varying(off.div(at.w)) as unknown as THREE.Node<'vec2'>
  material.opacityNode = far.dot(far).negate().exp().mul(varying(how.x)).mul(fading())
  const mesh = new THREE.Mesh(square, material)
  mesh.frustumCulled = false
  // nobody means to point at it
  mesh.raycast = () => {}
  return mesh
}

interface Sole { bone: THREE.Bone; under: THREE.Vector3; radius: number }
/** `tips` are the last bones on the way to the soles. */
interface Body { soles: Sole[]; tips: THREE.Bone[]; tall: number }
/** `share` is how much of their two shades lies on the floor, undefined until they are seen there, and `place` is where in the scene their first sole was then. */
interface Someone extends Body { share?: number; place: THREE.Vector3 }
/** Whoever comes this close to where somebody has just gone takes over their shades: it is the same person in another body or other clothes. Meters. */
const SAME = 0.5

/** Lays both shades where the heels and balls of the feet of the people on the stage touch the floor, read from their bones. */
function feet(scene: THREE.Scene, camera: THREE.PerspectiveCamera, spots: Spots, floor: Stage['floor']) {
  const dark = underfoot(spots), known = new WeakMap<THREE.Skeleton, Body>()
  const matrix = new THREE.Matrix4(), inside = new THREE.Matrix4(), at = new THREE.Vector3(), view = new THREE.Frustum(), around = new THREE.Sphere(new THREE.Vector3(), 2 * REACH)
  scene.add(dark)
  const bodyOf = (skeleton: THREE.Skeleton): Body => {
    let body = known.get(skeleton)
    if (body) return body
    const { bones, boneInverses } = skeleton, heights = boneInverses.map((m) => at.setFromMatrixPosition(matrix.copy(m).invert()).y)
    const soles = ['foot_l', 'ball_l', 'foot_r', 'ball_r'].flatMap((name) => {
      const i = bones.findIndex((b) => b.name === name), heel = name.startsWith('foot')
      return i < 0 ? [] : [{ bone: bones[i], under: new THREE.Vector3(0, -heights[i], heel ? -0.03 : 0.01), radius: heel ? 0.05 : 0.06 }]
    })
    known.set(skeleton, (body = { soles, tips: soles.map(({ bone }) => bone).filter((bone, _, all) => !all.some(({ parent }) => parent === bone)), tall: Math.max(...heights) }))
    return body
  }
  /** Everybody who is seen, by the bone of their first sole: clothes hang on the bones of the body that stands before them. */
  const find = (o: THREE.Object3D, all: Map<THREE.Bone, Someone>) => {
    if (!o.visible || (o as THREE.Bone).isBone) return
    // a page may bind its mesh later
    if (o instanceof THREE.SkinnedMesh && o.skeleton) {
      const body = bodyOf(o.skeleton), first = body.soles[0]?.bone
      if (first && !all.has(first)) all.set(first, { ...body, share: before.get(first)?.share, place: new THREE.Vector3() })
    }
    for (const child of o.children) find(child, all)
  }
  /** Those who are largest in the picture, less so where the floor fades. Who has no floor left comes after them, and whose feet are outside the picture last. */
  const largest = (all: Someone[]): Set<Someone> => {
    view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem)
    const size = new Map(all.map((one) => {
      const { matrixWorld } = one.soles[0].bone, floor = 1 - THREE.MathUtils.smoothstep(Math.hypot(one.place.x, one.place.z), WHOLE, ENDS)
      around.center.setFromMatrixPosition(matrixWorld)
      return [one, view.intersectsSphere(around) ? one.tall * pixelsPerMeter(around.center, matrixWorld, camera, 1) * (one.share ? KEEPS : 1) * Math.max(floor, 1e-3) : 0]
    }))
    return new Set([...all].sort((a, b) => size.get(b)! - size.get(a)!).slice(0, MANY))
  }
  /** How far the floor goes on level from (x, y, z) to one side, at most `most`. */
  const level = (x: number, y: number, z: number, dx: number, dz: number, most: number) => {
    const same = (far: number) => Math.abs(floor.height(x + dx * far, z + dz * far) - y) < 0.01
    if (same(most)) return most
    let from = 0, to = most
    for (let i = 0; i < 7; i++) {
      const middle = (from + to) / 2
      if (same(middle)) from = middle
      else to = middle
    }
    return from
  }
  let before = new Map<THREE.Bone, Someone>()
  return {
    /** once a picture, with the seconds since the last one */
    stand(passed: number) {
      const seen = new Map<THREE.Bone, Someone>()
      find(scene, seen)
      const all = [...seen.values()], gone = [...before].filter(([bone]) => !seen.has(bone)).map(([, one]) => one)
      before = seen
      // three.js moves the bones along only when it draws, and that would be one picture late
      for (const { tips } of all) for (const tip of tips) tip.updateWorldMatrix(true, false)
      inside.copy(scene.matrixWorld).invert()
      for (const one of all) {
        one.place.setFromMatrixPosition(one.soles[0].bone.matrixWorld).applyMatrix4(inside)
        if (one.share !== undefined || !gone.length) continue
        const away = gone.map(({ place }) => place.distanceTo(one.place)), nearest = away.indexOf(Math.min(...away))
        if (away[nearest] < SAME) one.share = gone.splice(nearest, 1)[0].share
      }
      const chosen = all.length > MANY ? largest(all) : new Set(all), step = passed / HANDOVER
      let taken = 0, n = 0
      for (const { share } of all) if (share) taken++
      for (const one of all) {
        // whoever comes brings their shades along. Later nobody gets them before somebody else has let go of theirs
        const free = one.share || taken < MANY
        if (!one.share && chosen.has(one) && free) taken++
        if (one.share === undefined) one.share = chosen.has(one) && free ? 1 : 0
        else one.share = THREE.MathUtils.clamp(one.share + (!chosen.has(one) ? -step : free ? step : 0), 0, 1)
        if (!one.share) continue
        for (const { bone, under, radius } of one.soles) {
          const { x, y: sole, z } = at.copy(under).applyMatrix4(bone.matrixWorld).applyMatrix4(inside), y = floor.height(x, z)
          // gone when the sole is 10 cm up, and wider and softer on the way
          const up = THREE.MathUtils.clamp((sole - y) / 0.1, 0, 1), wide = radius * (1 + up), most = up < 1 ? WIDE * wide : 0
          spots.at[n].set(x, y, z, wide)
          spots.how[n].set(one.share * UNDER * (1 - up) ** 2, -Math.log(one.share) * REACH ** 2, 0, 0)
          spots.edge[n++].set(level(x, y, z, -1, 0, most), level(x, y, z, 1, 0, most), level(x, y, z, 0, -1, most), level(x, y, z, 0, 1, most))
        }
      }
      // without bones the middle of the stage is the best guess
      if (!n) spots.at[n].set(0, 0, 0, 1), spots.how[n].set(0, 0, 0, 0), spots.edge[n++].set(0, 0, 0, 0)
      dark.geometry.instanceCount = spots.many.value = n
    },
    dispose() {
      dark.removeFromParent()
      dark.geometry.dispose()
      dark.material.dispose()
    },
  }
}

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
  ground.opacityNode = fading()
  ground.depthWrite = false
  // The walking view finds the floor by this shape.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 64), ground), floor: Stage['floor'] = { mesh: disc, height: () => 0 }
  disc.rotation.x = -Math.PI / 2
  disc.receiveShadow = true
  scene.add(disc)

  const camera = new THREE.PerspectiveCamera(LENS.person, 1, 0.05, 60), people = feet(scene, camera, ground.spots, floor)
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
  // The minimum width defaults to a standing portrait. Neither the aspect nor the width changes the lens.
  let width = shown * 0.5, covered = 0, topped = 0, free = 1
  const fit = () => distanceTo(shown / free, width, camera)
  const near = (height: number) => lensOf(height) === 'face'
  let held = 0
  const reach = () => {
    // head and shoulders need more than a head
    if (near(shown)) light.hold('head', shown * 0.62)
    else light.hold(lensOf(shown) === 'group' ? 'group' : 'person')
    held = shown
  }
  const frame = (azimuth: number) => {
    camera.fov = LENS[lensOf(shown)]
    camera.updateProjectionMatrix()
    reach()
    const distance = fit()
    controls.maxDistance = Math.max(16, distance)
    controls.target.copy(goal)
    standAt(camera.position, goal, azimuth * RAD, distance)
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

  let across = 0, down = 0
  /** Puts as much of the person as before, from the same side, in the middle of what is free. The canvas is left alone: whatever size it is given empties it, even the one it has. */
  const compose = () => {
    if (!down) return
    const was = fit()
    camera.aspect = across / down
    open.value = 1 - Math.min(covered / down, 0.8)
    free = Math.max(0.2, open.value - topped / down)
    camera.setViewOffset(across, down, 0, ((1 - open.value) * down - topped) / 2, across, down)
    const distance = fit()
    controls.maxDistance = Math.max(16, distance, refit(camera.position, controls.target, controls.target, was, distance))
  }
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h || (w === across && h === down)) return
    across = w
    down = h
    renderer.setSize(w, h, false)
    compose()
  }
  camera.position.set(0, 0.9, 8)
  controls.target.copy(goal)
  // The studio asks for the size as each of its pictures begins. The observer speaks after that picture, which a new size would take off the screen, so it is only for a page that draws by itself.
  const watch = new ResizeObserver(() => { if (renderer.getAnimationLoop() !== draw) resize() })
  watch.observe(canvas)
  resize()
  frame(20)

  const updates = new Set<(time: number, delta: number) => void>()
  const stats = { frameMs: 0, drawCalls: 0, triangles: 0 }
  const timer = new THREE.Timer()
  timer.connect(document)
  let frames = 0
  const draw = (now: number) => {
    const start = performance.now()
    resize()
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
    people.stand(frozen ? HANDOVER : passed)
    renderer.render(scene, camera)
    stats.frameMs += (performance.now() - start - stats.frameMs) * 0.05
    stats.drawCalls = renderer.info.render.drawCalls
    stats.triangles = renderer.info.render.triangles
    if (++frames === 4) (window as unknown as { READY: boolean }).READY = true
  }
  renderer.setAnimationLoop(draw)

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
      compose()
    },
    rig: { lock: (on) => void (locked = on), face },
    onFrame(update) {
      updates.add(update)
      return () => updates.delete(update)
    },
    look(target, height, azimuth = 20, wide = height * 0.5) {
      goal.set(...target)
      if (!fresh) return
      fresh = false
      shown = height
      width = wide
      frame((side = turned ? controls.getAzimuthalAngle() / RAD : azimuth))
    },
    follow(at, height, wide = height * 0.5, moving = false) {
      if (typeof at === 'number') goal.y = at
      else goal.set(...at)
      if (fresh) return stage.look(goal.toArray(), height, side, wide)
      const was = fit()
      shown = height
      width = wide
      const distance = fit(), radius = refit(camera.position, controls.target, goal, was, distance)
      // OrbitControls clamps on every update. Keep the old limit until the camera has come back.
      controls.maxDistance = Math.max(16, distance, radius, moving ? controls.maxDistance : 0)
      // The shadow of a head ends just outside its picture, so it has to grow with it. In the middle of a transition its edges would crawl.
      if (!moving && shown !== held && (near(shown) || near(held))) reach()
    },
    reframe: () => void (fresh = true),
    dispose() {
      renderer.setAnimationLoop(null)
      watch.disconnect()
      timer.dispose()
      controls.dispose()
      people.dispose()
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
