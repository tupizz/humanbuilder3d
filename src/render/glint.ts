/**
 * What an eye mirrors of the lamps in its scene: one soft window for the strongest light that reaches it, none where there is no such light.
 * Everything about a lamp is a value that the shader reads, so nothing is compiled when one moves, changes or gives way to another.
 */
import * as THREE from 'three/webgpu'
import { float, Fn, lightShadowMatrix, smoothstep, step, texture, uniform, vec3, vec4 } from 'three/tsl'
import { KEY, mirrored } from './light.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>
type V4 = THREE.Node<'vec4'>

/** Where the window of the studio stands in an eye, lower than the key so that the lid does not hide it, degrees; half its width and height one meter away; and what it shows of a light of strength 1. */
const PANE = 24, HALF: [number, number] = [0.3, 0.36], GAIN = [1, 0.97, 0.92].map((c, k) => (c * 1.3) / (new THREE.Color(KEY.color).toArray()[k] * KEY.intensity))
/** A lamp with this share of the strength of the strongest one begins to show beside it; as strong, each shows half. */
const RIVAL = 0.7
/** A light this far behind the face, as cosines to the way it looks, does not reach the eyes: the skull has it in the way. */
const FRONT = -0.35, BEHIND = -0.65
/** What shades an eye is looked for from here on, meters: the nose, a brow or the hair hides a lamp from a point of the eye, not the window from all of it. */
const CLEAR = 0.35

const RAD = Math.PI / 180, LOWER = ((KEY.up - PANE) * RAD) / Math.sin(2 * KEY.up * RAD)
const here = new THREE.Vector3(), there = new THREE.Vector3(), aim = new THREE.Vector3(), ahead = new THREE.Vector3()

/** How far a lamp with a place shines, as three.js has it. */
function fades(far: number, { distance, decay }: THREE.PointLight | THREE.SpotLight): number {
  const share = 1 / Math.max(far ** decay, 0.01)
  return distance > 0 ? share * THREE.MathUtils.clamp(1 - (far / distance) ** 4, 0, 1) ** 2 : share
}

/** Whether this kind of lamp has a place in an eye. */
const known = (light: THREE.Light): boolean => mirrored.get(light) !== false && (light instanceof THREE.DirectionalLight || light instanceof THREE.PointLight || light instanceof THREE.SpotLight || light instanceof THREE.RectAreaLight)

/** One lamp as one eye has it, in the world. */
class Glint {
  /** towards its window, and how strong it is at the eye */
  at = uniform(new THREE.Vector4())
  /** the two ways along the window, and half its size that way */
  across = uniform(new THREE.Vector4())
  along = uniform(new THREE.Vector4())
  color = uniform(new THREE.Vector3())
  /** where its shadow is asked for */
  from = uniform(new THREE.Vector3())
  light: THREE.Light
  constructor(light: THREE.Light) {
    this.light = light
    this.at.onObjectUpdate(({ object }) => void this.tell(object!))
  }

  /** All of it for the eye that is drawn next. */
  private tell(eye: THREE.Object3D): void {
    const { light } = this
    here.setFromMatrixPosition(eye.matrixWorld)
    there.setFromMatrixPosition(light.matrixWorld)
    let strength = light.intensity, far = Infinity, wide = HALF[0], high = HALF[1]
    if (light instanceof THREE.DirectionalLight) there.sub(aim.setFromMatrixPosition(light.target.matrixWorld)).normalize()
    else {
      far = there.sub(here).length()
      there.divideScalar(far || 1)
      if (light instanceof THREE.RectAreaLight) {
        // it shines along its own -Z, and has a size of its own
        const facing = Math.max(0, aim.setFromMatrixColumn(light.matrixWorld, 2).normalize().dot(there))
        strength *= (facing * light.width * light.height) / far ** 2
        wide = Math.max(0.05, light.width / 2 / far)
        high = Math.max(0.05, light.height / 2 / far)
      } else strength *= fades(far, light as THREE.PointLight | THREE.SpotLight)
      if (light instanceof THREE.SpotLight) {
        const axis = aim.setFromMatrixPosition(light.target.matrixWorld).sub(ahead.setFromMatrixPosition(light.matrixWorld)).normalize().negate()
        strength *= THREE.MathUtils.smoothstep(axis.dot(there), Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)))
      }
    }
    this.from.value.copy(here).addScaledVector(there, Math.min(CLEAR, far / 2))
    // the head bears the eye, which itself turns to and fro
    const front = THREE.MathUtils.smoothstep(ahead.setFromMatrixColumn((eye.parent ?? eye).matrixWorld, 2).normalize().dot(there), BEHIND, FRONT)
    const { r, g, b } = light.color, [red, green, blue] = GAIN, shown = (strength * HALF[0] * HALF[1]) / (wide * high)
    this.color.value.set(r * red * shown, g * green * shown, b * blue * shown)
    // The lids hide what comes from high up or from below, so its window stands nearer to the horizon; straight above there is no lower side to go to.
    const up = Math.asin(THREE.MathUtils.clamp(there.y, -1, 1)), pane = up - LOWER * Math.sin(2 * up), level = Math.hypot(there.x, there.z), x = level > 1e-6 ? there.x / level : 0, z = level > 1e-6 ? there.z / level : 1
    this.at.value.set(x * Math.cos(pane), Math.sin(pane), z * Math.cos(pane), strength * (0.2126 * r + 0.7152 * g + 0.0722 * b) * front)
    this.across.value.set(z, 0, -x, wide)
    this.along.value.set(-x * Math.sin(pane), Math.cos(pane), -z * Math.sin(pane), high)
  }

  /** The window where the mirrored view meets it. The film of the eye bends and blurs it: it has round corners and no hard edge. */
  window(view: V3): F {
    const { at, across, along } = this as unknown as Record<string, V4>
    const ahead = view.dot(at.xyz), x = view.dot(across.xyz).div(ahead.max(0.05)), y = view.dot(along.xyz).div(ahead.max(0.05))
    const off = x.abs().div(across.w).pow(3).add(y.abs().div(along.w).pow(3)).pow(1 / 3)
    return smoothstep(1.25, 0, off).mul(step(0.05, ahead)) as F
  }

  /** 1 where nothing stands between the lamp and the face, read once from the map of shadows that the lamp has anyway. */
  reaches(builder: THREE.NodeBuilder, shadowNode: Shadowed | null): F {
    const { shadow } = this.light as THREE.DirectionalLight, map = shadow?.map?.depthTexture
    // a map of variances is no map of depths, and one in tiles or steps has a node of its own
    if (mirrored.get(this.light) || !this.light.castShadow || !map?.compareFunction || !shadowNode?.setupShadowFilter) return float(1) as F
    const shadowCoord = shadowNode.setupShadowCoord(builder, lightShadowMatrix(this.light).mul(vec4(this.from, 1)))
    const filterFn = this.light instanceof THREE.PointLight ? undefined : ({ depthTexture, shadowCoord: at }: { depthTexture: THREE.DepthTexture; shadowCoord: V3 }) => texture(depthTexture, at.xy).compare(at.z)
    return shadowNode.setupShadowFilter(builder, { filterFn: filterFn ?? shadowNode.getShadowFilterFn(THREE.BasicShadowMap), depthTexture: map, shadowCoord, shadow, depthLayer: shadowNode.depthLayer }).toVar() as unknown as F
  }
}
/** What three.js has around a shadow map, for a lamp of any kind. */
interface Shadowed {
  depthLayer: number
  getShadowFilterFn(type: number): unknown
  setupShadowCoord(builder: THREE.NodeBuilder, position: V4): unknown
  setupShadowFilter?(builder: THREE.NodeBuilder, inputs: object): F
}
type LightNode = { light: THREE.Light; shadowNode: Shadowed | null }

/** Lights a wet eye and adds the window it mirrors. `view` is the mirrored view and `open` how much of the window the lids and the rim of the iris leave. */
export class WetLightingModel extends THREE.PhysicalLightingModel {
  private lamps = new Map<THREE.Light, LightNode>()
  private view: V3
  private open: F
  constructor(view: V3, open: F) {
    super(true)
    this.view = view
    this.open = open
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
    const { outgoingLight } = builder.context as { outgoingLight: V3 }
    // within a function of its own, because the maps of shadows are only there once the lamps are built
    const seen = Fn((inner: THREE.NodeBuilder) => {
      const all = lamps.map((lamp) => {
        const glint = new Glint(lamp.light), reached = glint.reaches(inner, lamp.shadowNode)
        return { reached, strength: (glint.at as unknown as V4).w.mul(reached).toVar(), light: glint.color.mul(glint.window(this.view)).mul(reached) }
      })
      if (all.length === 1) return all[0].light
      const most = all.reduce<F>((most, { strength }) => most.max(strength) as F, float(1e-6) as F).toVar()
      const shares = all.map(({ strength }) => smoothstep(RIVAL, 1, strength.div(most)).toVar())
      const sum = shares.reduce<F>((sum, share) => sum.add(share) as F, float(0) as F).max(1e-6)
      return all.reduce<V3>((sum, { light }, i) => sum.add(light.mul(shares[i])) as V3, vec3(0) as V3).div(sum)
    })
    outgoingLight.addAssign((seen() as unknown as V3).mul(this.open))
  }
}
