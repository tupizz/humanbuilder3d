/**
 * What is seen between the lips: wet teeth, gums and the tongue, drawn by one material. No light but what comes in between the lips reaches any of it, and the map of shadows is too coarse
 * for that and knows nothing of the light of the room. So the lips are told to the shader as one opening, and each point works out how much of the room it sees through it.
 */
import * as THREE from 'three/webgpu'
import { attribute, cameraWorldMatrix, float, mix, modelWorldMatrixInverse, mx_noise_float, normalView, positionLocal, positionViewDirection, reflect, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import { offSurface } from './off.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

/** The opening between the lips of one person: a line above and one below, both from corner to corner, on a surface that curves back towards the corners. It lies in `userData.lips` of all that is in their mouth. */
export function lipsOf() {
  const corners = new THREE.Vector4(0, 1e-3, 0, 0), middle = new THREE.Vector4(), flat = new THREE.Vector2(2, 2)
  return {
    /** the middle between the corners and half the way from one to the other, their height and how far forward they are */
    corners,
    /** the upper and the lower edge in the middle, how far forward they are there, and how far apart, all metres */
    middle,
    /** how flat both edges run before they bend to the corners */
    flat,
    /** `rim` goes along the edges from one corner to the other, an upper and a lower point by turns, 3 numbers each. */
    tell(rim: Float32Array): void {
      const pairs = rim.length / 6, at = (pair: number, low: number, k: number) => rim[pair * 6 + low * 3 + k], both = (pair: number, k: number) => (at(pair, 0, k) + at(pair, 1, k)) / 2, last = pairs - 1
      const middleX = (both(0, 0) + both(last, 0)) / 2, half = (both(last, 0) - both(0, 0)) / 2, y = (both(0, 1) + both(last, 1)) / 2, z = (both(0, 2) + both(last, 2)) / 2
      /** the height or the depth of one edge at this share of the way to a corner, both sides together */
      const along = (share: number, low: number, k: number) => {
        let sum = 0
        for (const side of [-1, 1]) {
          const x = middleX + side * share * half
          let pair = 0
          while (pair < last - 1 && at(pair + 1, low, 0) < x) pair++
          const a = at(pair, low, 0), b = at(pair + 1, low, 0), t = b > a ? Math.min(1, Math.max(0, (x - a) / (b - a))) : 0
          sum += at(pair, low, k) + (at(pair + 1, low, k) - at(pair, low, k)) * t
        }
        return sum / 2
      }
      const upper = along(0, 0, 1), lower = along(0, 1, 1)
      corners.set(middleX, half, y, z)
      middle.set(upper, lower, (along(0, 0, 2) + along(0, 1, 2)) / 2, upper - lower)
      const bend = (low: number, mid: number) => { const left = Math.abs(mid - y) > 0.0005 ? (along(0.6, low, 1) - y) / (mid - y) : 0.64; return THREE.MathUtils.clamp(Math.log(1 - THREE.MathUtils.clamp(left, 0.2, 0.97)) / Math.log(0.6), 1, 6) }
      flat.set(bend(0, upper), bend(1, lower))
    },
  }
}
export type Lips = ReturnType<typeof lipsOf>

/** The same for the shader, which asks each part it draws. */
function opening() {
  const told = (object: THREE.Object3D | null) => object!.userData.lips as Lips
  const corners = uniform(new THREE.Vector4()).onObjectUpdate(({ object }, self) => void self.value.copy(told(object).corners))
  const middle = uniform(new THREE.Vector4()).onObjectUpdate(({ object }, self) => void self.value.copy(told(object).middle))
  const flat = uniform(new THREE.Vector2()).onObjectUpdate(({ object }, self) => void self.value.copy(told(object).flat))
  const edges = (x: F) => {
    const t = x.sub(corners.x).div(corners.y).abs().clamp(0, 1)
    return {
      upper: mix(middle.x, corners.z, t.pow(flat.x)) as F,
      lower: mix(middle.y, corners.z, t.pow(flat.y)) as F,
      front: mix(middle.z, corners.w, t.mul(t)) as F,
    }
  }
  /** How much of what comes from there gets in, for a point of the mouth and a direction in the space of the head. The deeper it lies the softer the edge. */
  const through = (at: V3, way: V3, soft: number): F => {
    const ahead = way.z.max(0.04), first = edges(at.x).front.sub(at.z).max(0).div(ahead), meets = at.x.add(way.x.mul(first)) as F
    const far = edges(meets).front.sub(at.z).max(0).div(ahead).toVar(), x = at.x.add(way.x.mul(far)) as F, y = at.y.add(way.y.mul(far)), { upper, lower } = edges(x), wide = far.mul(soft).add(0.0006)
    const inside = smoothstep(wide.negate(), wide, upper.sub(y)).mul(smoothstep(wide.negate(), wide, y.sub(lower))).mul(smoothstep(wide.negate(), wide, corners.y.sub(x.sub(corners.x).abs())))
    // a shut mouth lets nothing in, and in front of the lips there is nothing in the way
    return mix(inside.mul(smoothstep(0, 0.0015, middle.w)), 1, smoothstep(0.0006, 0, far)).mul(smoothstep(0, 0.12, way.z)) as F
  }
  /** Which share of the room a point sees between the lips. */
  const open = (at: V3): F => {
    const { upper, lower, front } = edges(at.x), deep = front.sub(at.z).max(0.0009).toVar()
    const sine = (a: F) => a.div(a.mul(a).add(deep.mul(deep)).sqrt())
    const high = sine(upper.sub(at.y) as F).sub(sine(lower.sub(at.y) as F)).mul(0.5).max(0), wide = sine(corners.x.add(corners.y).sub(at.x) as F).sub(sine(corners.x.sub(corners.y).sub(at.x) as F)).mul(0.5).max(0)
    return high.mul(wide) as F
  }
  /** The cheeks stand close beside the rows of teeth: what lies at a corner is in their shade. */
  const beside = (at: V3): F => smoothstep(0.62, 1.0, at.x.sub(corners.x).div(corners.y).abs()).mul(0.9).oneMinus() as F
  return { through, open, beside }
}

/** A direction of the view in the space of the head. */
const inHead = (way: V3): V3 => modelWorldMatrixInverse.mul(vec4(cameraWorldMatrix.mul(vec4(way, 0)).xyz, 0)).xyz.normalize() as V3

/** Lamps shine in between the lips, softened by how large they are, and from nowhere else. */
class MouthLightingModel extends THREE.PhysicalLightingModel {
  lips: ReturnType<typeof opening>
  constructor(lips: ReturnType<typeof opening>) {
    super(true)
    this.lips = lips
  }
  direct(input: Parameters<THREE.PhysicalLightingModel['direct']>[0], builder: THREE.NodeBuilder) {
    const way = inHead(input.lightDirection as V3), at = positionLocal as unknown as V3, past = this.lips.through(at, way, 0.35).mul(this.lips.beside(at))
    super.direct({ ...input, lightColor: (input.lightColor as V3).mul(past) } as typeof input, builder)
  }
}

type Rgb = [number, number, number]
/** Enamel in the middle of a tooth, next to the gum and at the edge that bites, where light goes through; gum; and the tongue. Linear. */
const ENAMEL: Rgb = [0.66, 0.6, 0.49], NECK: Rgb = [0.55, 0.45, 0.3], EDGE: Rgb = [0.5, 0.5, 0.47], GUM: Rgb = [0.4, 0.135, 0.12], TONGUE: Rgb = [0.36, 0.13, 0.115]
/** What light becomes that goes from wall to wall in there before it comes out. */
const FLESH: Rgb = [0.055, 0.016, 0.013]

/** Reads `mouth` from the geometry: where on its tooth a point lies (0 in the gum, 1 at the edge), and what it is: 0 tooth, 0.5 gum, 1 tongue. */
function made() {
  const material = new THREE.MeshPhysicalNodeMaterial(), lips = opening(), at = positionLocal as unknown as V3, told = attribute<'vec2'>('mouth', 'vec2'), along = told.x, soft = smoothstep(0.2, 0.4, told.y), tongue = smoothstep(0.7, 0.9, told.y)
  const patch = mx_noise_float(at.mul(420)).mul(0.5).add(mx_noise_float(at.mul(1300)).mul(0.25)) as F
  const enamel = mix(mix(vec3(...NECK), vec3(...ENAMEL), smoothstep(0.12, 0.55, along)), vec3(...EDGE), smoothstep(0.8, 1, along).mul(0.7)).mul(patch.mul(0.05).add(1))
  const flesh = mix(vec3(...GUM), vec3(...TONGUE), tongue).mul(patch.mul(0.3).add(1))
  const colour = mix(enamel, flesh, soft)
  const beside = lips.beside(at).toVar(), open = lips.open(at).mul(beside).toVar()
  material.colorNode = colour
  material.aoNode = open
  // what comes back from the walls is a red dusk, as much of it as came in between the lips
  material.emissiveNode = colour.mul(vec3(...FLESH)).mul(smoothstep(0, 0.12, lips.open(at)).mul(0.6))
  material.roughnessNode = mix(float(0.34), float(0.5), soft)
  const mirrored = inHead(reflect(positionViewDirection.negate(), normalView) as unknown as V3)
  // a film of water lies on all of it, and shows the room as far as the lips leave it open
  material.clearcoatNode = lips.through(at, mirrored, 0.25).mul(beside).mul(mix(float(0.9), float(0.55), soft))
  material.clearcoatRoughnessNode = mix(float(0.07), float(0.2).add(patch.mul(0.12)), soft)
  material.specularIntensityNode = lips.through(at, mirrored, 0.6).mul(beside).mul(0.6)
  material.setupLightingModel = () => new MouthLightingModel(lips)
  material.receivedShadowPositionNode = offSurface()
  return material
}
let one: THREE.MeshPhysicalNodeMaterial | undefined
/** One for everybody, so that its program is made once. */
export const mouthMaterial = (): THREE.Material => (one ??= made())
