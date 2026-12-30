/**
 * What an eye mirrors of the lamps in its scene: one soft window for the strongest light that reaches it, none where there is no such light.
 * Everything about a lamp is a value that the shader reads, so nothing is compiled when one moves, changes or gives way to another.
 */
import * as THREE from 'three/webgpu'
import { float, Fn, lightShadowMatrix, smoothstep, step, texture, uniform, vec3, vec4 } from 'three/tsl'
import { KEY, mirrored, rigTurn, towards, turned, type Triple } from './light.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

/** Where the window of the studio stands in an eye, lower than the key so that the lid does not hide it, degrees; half its width and height one meter away; its color there, and how bright it is. */
const PANE = 24, HALF = [0.3, 0.36] as const, COLOR = [1, 0.97, 0.92], BRIGHT = 1.3
/** What an eye makes of the color of a lamp, and of its strength. */
const TINT = new THREE.Color(KEY.color).toArray().map((c, k) => COLOR[k] / c), SHARE = BRIGHT / KEY.intensity
/** The way to that window, the way across it and the way up, before the light is turned. */
const STUDIO: Triple[] = [towards({ turn: KEY.turn, up: PANE }), towards({ turn: KEY.turn + 90, up: 0 }), towards({ turn: KEY.turn + 180, up: 90 - PANE })]
/** A lamp with this share of the strength of the strongest one begins to show beside it; as strong, each shows half. */
const RIVAL = 0.7
/** A light this far behind the face, as cosines to the way it looks, does not reach the eyes: the skull has it in the way. */
const FRONT = -0.35, BEHIND = -0.65
/** What shades an eye is looked for from here on, meters: the nose, a brow or the hair hides a lamp from a point of the eye, not the window from all of it. */
const CLEAR = 0.35
/** The smallest half of a window that has a size: a smaller one would flicker. */
const LEAST = 0.05
/** The lids hide what comes from high up or from below, so a window stands nearer to the horizon than its lamp: by this much times the sine of twice the height, radians. The key of the studio comes down to `PANE`. */
const LOWER = THREE.MathUtils.degToRad(KEY.up - PANE) / Math.sin(2 * THREE.MathUtils.degToRad(KEY.up))
const here = new THREE.Vector3(), there = new THREE.Vector3(), aim = new THREE.Vector3(), axis = new THREE.Vector3()

/** How far a lamp with a place shines, as three.js has it. */
function fades(far: number, { distance, decay }: THREE.PointLight | THREE.SpotLight): number {
  const share = 1 / Math.max(far ** decay, 0.01)
  return distance > 0 ? share * THREE.MathUtils.clamp(1 - (far / distance) ** 4, 0, 1) ** 2 : share
}

/** Whether this kind of lamp has a place in an eye. */
const known = (light: THREE.Light): boolean => mirrored.get(light) !== false && (light instanceof THREE.DirectionalLight || light instanceof THREE.PointLight || light instanceof THREE.SpotLight || light instanceof THREE.RectAreaLight)

/** One lamp as one eye has it, in the world. */
class Glint {
  /** the way to its window, across it and up it; for the key of the studio only what these differ from the ones it is built with */
  ways = [0, 1, 2].map(() => uniform(new THREE.Vector3()))
  /** half the window, for a lamp that has a size */
  half = uniform(new THREE.Vector2(...HALF))
  color = uniform(new THREE.Vector3())
  bright = uniform(0)
  /** what it is worth beside other lamps */
  weight = uniform(0)
  /** where its shadow is asked for */
  from = uniform(new THREE.Vector3())
  light: THREE.Light
  constructor(light: THREE.Light) {
    this.light = light
    this.bright.onObjectUpdate(({ object }) => void this.tell(object!))
  }

  /** All of it for the eye that is drawn next. */
  private tell(eye: THREE.Object3D): void {
    const { light } = this, { r, g, b } = light.color, half = this.half.value
    here.setFromMatrixPosition(eye.matrixWorld)
    there.setFromMatrixPosition(light.matrixWorld)
    let strength = light.intensity, far = Infinity
    if (light instanceof THREE.DirectionalLight) there.sub(aim.setFromMatrixPosition(light.target.matrixWorld)).normalize()
    else {
      far = there.sub(here).length()
      there.divideScalar(far || 1)
      if (light instanceof THREE.RectAreaLight) {
        // it shines along its own -Z
        const off = Math.max(far, 0.1)
        strength *= (Math.max(0, aim.setFromMatrixColumn(light.matrixWorld, 2).normalize().dot(there)) * light.width * light.height) / off ** 2
        half.set(Math.max(LEAST, light.width / 2 / off), Math.max(LEAST, light.height / 2 / off))
      } else strength *= fades(far, light as THREE.PointLight | THREE.SpotLight)
      if (light instanceof THREE.SpotLight) {
        axis.setFromMatrixPosition(light.matrixWorld).sub(aim.setFromMatrixPosition(light.target.matrixWorld)).normalize()
        strength *= THREE.MathUtils.smoothstep(axis.dot(there), Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)))
      }
    }
    this.from.value.copy(here).addScaledVector(there, Math.min(CLEAR, far / 2))
    this.color.value.set(r * TINT[0], g * TINT[1], b * TINT[2])
    // the same light out of a smaller window is brighter
    this.bright.value = (strength * SHARE * HALF[0] * HALF[1]) / (half.x * half.y)
    // the head bears the eye, which itself turns to and fro
    const front = aim.setFromMatrixColumn((eye.parent ?? eye).matrixWorld, 2).normalize().dot(there)
    this.weight.value = strength * (0.2126 * r + 0.7152 * g + 0.0722 * b) * THREE.MathUtils.smoothstep(front, BEHIND, FRONT)
    // straight above and below there is no side to lower it to
    const up = Math.asin(THREE.MathUtils.clamp(there.y, -1, 1)), pane = up - LOWER * Math.sin(2 * up), c = Math.cos(pane), s = Math.sin(pane)
    const level = Math.hypot(there.x, there.z), x = level > 1e-6 ? there.x / level : 0, z = level > 1e-6 ? there.z / level : 1
    this.ways[0].value.set(x * c, s, z * c)
    this.ways[1].value.set(z, 0, -x)
    this.ways[2].value.set(-x * s, c, -z * s)
    if (mirrored.get(light)) for (let k = 0; k < 3; k++) {
      const way = this.ways[k].value.sub(aim.fromArray(STUDIO[k]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, rigTurn.value))
      if (way.length() < 1e-6) way.set(0, 0, 0)
    }
  }

  /** The window where the mirrored view meets it. The film of the eye bends and blurs it: it has round corners and no hard edge. */
  window(view: V3): F {
    // the light of the studio is turned in the shader, as in the rest of its picture: turned here, a point now and then would be rounded to the next tone
    const [to, x, y] = this.ways.map((way, k) => (mirrored.get(this.light) ? turned(STUDIO[k]).add(way) : way) as V3), sized = this.light instanceof THREE.RectAreaLight
    const ahead = view.dot(to), across = view.dot(x).div(ahead.max(0.05)), along = view.dot(y).div(ahead.max(0.05))
    const off = across.abs().div(sized ? this.half.x : HALF[0]).pow(3).add(along.abs().div(sized ? this.half.y : HALF[1]).pow(3)).pow(1 / 3)
    return smoothstep(1.25, 0, off).mul(step(0.05, ahead)) as F
  }

  /** 1 where nothing stands between the lamp and the face, read once from the map of shadows that the lamp has anyway; nothing for a lamp without one. */
  reaches(builder: THREE.NodeBuilder, shadowNode: Shadowed | null): F | undefined {
    const { shadow } = this.light as THREE.DirectionalLight, map = shadowNode?.vsmShadowMapHorizontal?.texture ?? shadow?.map?.depthTexture
    // shadows in tiles or steps have a node of their own, which cannot be asked for another place
    if (mirrored.get(this.light) || !this.light.castShadow || !map || !shadowNode?.setupShadowFilter) return undefined
    const once = ({ depthTexture, shadowCoord: at }: { depthTexture: THREE.DepthTexture; shadowCoord: V3 }) => texture(depthTexture, at.xy).compare(at.z)
    const filterFn = this.light instanceof THREE.PointLight ? shadowNode.getShadowFilterFn(THREE.BasicShadowMap) : shadowNode.vsmShadowMapHorizontal ? shadowNode.getShadowFilterFn(THREE.VSMShadowMap) : once
    const shadowCoord = shadowNode.setupShadowCoord(builder, lightShadowMatrix(this.light).mul(vec4(this.from, 1)))
    return shadowNode.setupShadowFilter(builder, { filterFn, depthTexture: map, shadowCoord, shadow, depthLayer: shadowNode.depthLayer }).toVar() as unknown as F
  }
}

/** What three.js has around a shadow map, for a lamp of any kind. */
interface Shadowed {
  depthLayer: number
  /** the blurred map, where shadows are of the kind that has one */
  vsmShadowMapHorizontal?: THREE.RenderTarget | null
  getShadowFilterFn(type: number): unknown
  setupShadowCoord(builder: THREE.NodeBuilder, position: THREE.Node<'vec4'>): unknown
  setupShadowFilter?(builder: THREE.NodeBuilder, inputs: object): F
}
type LightNode = { light: THREE.Light; shadowNode: Shadowed | null }

/** Lights a wet eye and adds the window it mirrors. `view` is the mirrored view, and `clip` leaves of a window what lids and iris do. */
export class WetLightingModel extends THREE.PhysicalLightingModel {
  private lamps = new Map<THREE.Light, LightNode>()
  private view: V3
  private clip: (window: F) => F
  constructor(view: V3, clip: (window: F) => F) {
    super(true)
    this.view = view
    this.clip = clip
  }
  direct(input: Parameters<THREE.PhysicalLightingModel['direct']>[0], builder: THREE.NodeBuilder) {
    this.meet(input)
    super.direct(input, builder)
  }
  directRectArea(input: Parameters<THREE.PhysicalLightingModel['directRectArea']>[0], builder: THREE.NodeBuilder) {
    this.meet(input)
    super.directRectArea(input, builder)
  }
  private meet(input: unknown): void {
    const { lightNode } = input as { lightNode: LightNode }
    if (known(lightNode.light)) this.lamps.set(lightNode.light, lightNode)
  }
  finish(builder: THREE.NodeBuilder) {
    super.finish(builder)
    const lamps = [...this.lamps.values()]
    if (!lamps.length) return
    // within a function of its own, because the maps of shadows are only there once the lamps are built
    const seen = Fn((inner: THREE.NodeBuilder) => {
      const all = lamps.map(({ light, shadowNode }) => {
        const glint = new Glint(light), reached = glint.reaches(inner, shadowNode), shown = glint.color.mul(this.clip(glint.window(this.view))).mul(glint.bright) as V3
        return { shown: reached ? (shown.mul(reached) as V3) : shown, weight: (reached ? glint.weight.mul(reached) : glint.weight) as F }
      })
      if (all.length === 1) return all[0].shown
      const most = all.reduce<F>((most, { weight }) => most.max(weight) as F, float(1e-6) as F).toVar(), shares = all.map(({ weight }) => smoothstep(RIVAL, 1, weight.div(most)).toVar())
      return all.reduce<V3>((sum, { shown }, i) => sum.add(shown.mul(shares[i])) as V3, vec3(0) as V3).div(shares.reduce<F>((sum, share) => sum.add(share) as F, float(0) as F).max(1e-6))
    })
    ;(builder.context as { outgoingLight: V3 }).outgoingLight.addAssign(seen())
  }
}
