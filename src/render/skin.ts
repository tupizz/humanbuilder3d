// Skin in TSL: light wraps under the surface, shine by region, and a relief of pores, furrows and lines of age.
import * as THREE from 'three/webgpu'
import { Fn, atan, attribute, cameraPosition, diffuseColor, faceDirection, float, mix, modelWorldMatrixInverse, mx_noise_float, normalGeometry, normalLocal, normalView, normalWorld, positionGeometry, positionLocal, positionView, positionViewDirection, positionWorld, reflect, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { blocker } from './light.ts'
import { COARSE_TILE, FINE_TILE, GRAIN, skinGrain } from '../skin/grain.ts'

class SkinLightingModel extends THREE.PhysicalLightingModel {
  skull: ReturnType<typeof blocker>
  haired: THREE.Node<'float'>
  constructor(skull: ReturnType<typeof blocker>, haired: THREE.Node<'float'>) {
    super(true)
    this.skull = skull
    this.haired = haired
  }

  direct(input: Parameters<THREE.PhysicalLightingModel['direct']>[0], builder: THREE.NodeBuilder) {
    const toLamp = input.lightDirection as THREE.Node<'vec3'>
    // hair takes light that comes in low over forehead and temples, and lets only what falls straight into a parting reach the scalp
    const facing = normalView.dot(toLamp), scalp = smoothstep(0.35, 0.8, attribute<'vec4'>('marks', 'vec4').x)
    const crowned = mix(float(1), smoothstep(0.2, 0.55, facing), this.skull.crown.mul(this.haired)), parted = mix(float(1), smoothstep(0.4, 0.85, facing), scalp.mul(this.haired))
    const past = this.skull.open(toLamp).mul(crowned).mul(parted)
    const light = { ...input, lightColor: (input.lightColor as THREE.Node<'vec3'>).mul(past) } as typeof input
    const { lightDirection, lightColor, reflectedLight } = light as unknown as { lightDirection: THREE.Node<'vec3'>; lightColor: THREE.Node<'vec3'>; reflectedLight: { directDiffuse: THREE.Node<'vec3'> } }
    super.direct(light, builder)
    const nl = normalView.dot(lightDirection)
    // Red travels furthest below the surface, so the shade line turns warm instead of grey.
    const wrap = vec3(0.17, 0.09, 0.05)
    const soft = vec3(nl).add(wrap).div(wrap.add(1)).clamp(0, 1).pow(vec3(1.25))
    const scattered = soft.sub(nl.clamp(0, 1)).max(0)
    const through = positionViewDirection.dot(lightDirection.negate()).clamp(0, 1).pow(3).add(nl.negate().clamp(0, 1).mul(0.35))
    const blood = vec3(0.9, 0.22, 0.1).mul(attribute<'vec4'>('marks', 'vec4').y).mul(through).mul(0.35)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(scattered.add(blood)).mul(1 / Math.PI))
  }
}

export class SkinMaterial extends THREE.MeshPhysicalNodeMaterial {
  skull = blocker()
  /** 1 when hair stands on the scalp */
  haired = uniform(0)
  setupLightingModel() {
    return new SkinLightingModel(this.skull, this.haired)
  }
}

// Sky from above and light bounced off the floor, so the side away from the lamp keeps its form.
export const bounceLight = () => new THREE.Group()

type Float = THREE.Node<'float'>
type Vec3 = THREE.Node<'vec3'>

let tiles: { fine: THREE.DataTexture; coarse: THREE.DataTexture } | undefined
function grainTiles() {
  if (tiles) return tiles
  const tile = (data: Uint8Array<ArrayBuffer>) => {
    const t = new THREE.DataTexture(data, GRAIN, GRAIN, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const { fine, coarse } = skinGrain()
  return (tiles = { fine: tile(fine), coarse: tile(coarse) })
}

/** The shaded normal for a surface raised by a height whose change across the screen is known (Mikkelsen 2010). */
const raised = Fn(([dx, dy]: [Float, Float]) => {
  const across = positionView.dFdx(), up = positionView.dFdy()
  const r1 = up.cross(normalView), r2 = normalView.cross(across)
  const det = across.dot(r1).mul(faceDirection)
  return det.abs().mul(normalView).sub(det.sign().mul(dx.mul(r1).add(dy.mul(r2)))).normalize()
})

/**
 * Turns the head on a bust that stays: the whole angle above the jaw, less and less down the neck.
 * `turn` is yaw, pitch and roll in radians; `jaw` the height and depth of the angle of the jaw, then of the chin.
 */
export function bendNeck(material: THREE.MeshPhysicalNodeMaterial) {
  const turn = uniform(new THREE.Vector3()), pivot = uniform(new THREE.Vector3()), jaw = uniform(new THREE.Vector4())
  material.positionNode = Fn(() => {
    const top = mix(jaw.x, jaw.z, smoothstep(jaw.y, jaw.w, positionGeometry.z)).sub(0.004)
    const a = turn.mul(smoothstep(top.sub(0.085), top, positionGeometry.y))
    const c = a.cos().toVar(), s = a.sin().toVar()
    const around = (v: Vec3) => {
      const x = v.x.mul(c.z).sub(v.y.mul(s.z)), y = v.x.mul(s.z).add(v.y.mul(c.z))
      const y1 = y.mul(c.y).sub(v.z.mul(s.y)), z = v.z.mul(c.y).add(y.mul(s.y))
      return vec3(x.mul(c.x).add(z.mul(s.x)), y1, z.mul(c.x).sub(x.mul(s.x)))
    }
    normalLocal.assign(around(normalLocal))
    return around(positionLocal.sub(pivot)).add(pivot)
  })()
  return { turn, pivot, jaw }
}

/**
 * How much of what the skin would mirror is hidden by the neck, taken as an upright column.
 * Without it the lower edge of the jaw, seen at a grazing angle, mirrors a room that the neck stands in front of.
 * `neck`: how far forward its axis is, its radius, and the height it reaches, from the chest up; radius 0 is no neck.
 */
function behindNeck(neck: THREE.Node<'vec3'>) {
  const at = modelWorldMatrixInverse.mul(vec4(positionWorld, 1)).xyz.sub(vec3(0, 0, neck.x))
  const ray = modelWorldMatrixInverse.mul(vec4(reflect(positionWorld.sub(cameraPosition).normalize(), normalWorld), 0)).xyz
  const travel = at.xz.dot(ray.xz).negate().div(ray.xz.dot(ray.xz).max(1e-4))
  const nearest = at.add(ray.mul(travel))
  return smoothstep(neck.y.mul(1.15), neck.y.mul(0.25), nearest.xz.length()).mul(smoothstep(0, 0.04, travel)).mul(smoothstep(neck.z.add(0.04), neck.z.sub(0.03), nearest.y)).mul(smoothstep(neck.z.sub(0.2), neck.z.sub(0.12), nearest.y)).mul(step(0.001, neck.y))
}

export function skinMaterial() {
  const material = new SkinMaterial()
  const hair = uniform(new THREE.Color(0x201510))
  // A person's own dark marks: x, y, z and radius in metres, radius 0 is none; and how dark each is.
  const moles = Array.from({ length: 5 }, () => ({ place: uniform(new THREE.Vector4()), tone: uniform(0) }))
  const p = positionGeometry // the rest pose, so nothing swims when the body moves
  // Lines of age: the head frame's origin with how old the skin is, the outer corner of the left eye, what is this person's own.
  const frame = uniform(new THREE.Vector4()), corner = uniform(new THREE.Vector3()), own = uniform(new THREE.Vector4())
  const mouth = uniform(new THREE.Vector3()), neck = uniform(new THREE.Vector3())
  const q = p.sub(frame.xyz), old = frame.w

  // stubble, thin, cavity, lip; then pores, lines, oil, uneven
  const marks = attribute<'vec4'>('marks', 'vec4'), grain = attribute<'vec4'>('grain', 'vec4')
  const albedo = attribute<'vec3'>('color', 'vec3')
  const lip = smoothstep(0.1, 0.45, marks.w), wet = smoothstep(0.62, 0.98, marks.w)

  // Each tile is laid on from the three axes and blended by where the skin faces.
  const { fine, coarse } = grainTiles()
  const facing = normalGeometry.abs().pow(vec3(4)), face = facing.div(facing.x.add(facing.y).add(facing.z))
  const lay = (tile: THREE.Texture, size: number) => {
    const at = p.div(size)
    const x = texture(tile, at.zy).sub(0.502), y = texture(tile, at.xz).sub(0.502), z = texture(tile, at.xy).sub(0.502)
    return { x, y, z, sum: x.mul(face.x).add(y.mul(face.y)).add(z.mul(face.z)).mul(2) }
  }
  const near = lay(fine, FINE_TILE), broad = lay(coarse, COARSE_TILE)
  // From the slopes along each tile to one slope in space.
  const slope = (t: ReturnType<typeof lay>, pick: 'xy' | 'zw'): Vec3 => {
    const [a, b, c] = [t.x[pick], t.y[pick], t.z[pick]] as THREE.Node<'vec2'>[]
    return vec3(b.x.mul(face.y).add(c.x.mul(face.z)), a.y.mul(face.x).add(c.y.mul(face.z)), a.x.mul(face.x).add(b.y.mul(face.y))).mul(2)
  }
  const pore = broad.sum.w.max(0), blotch = broad.sum.z
  // Lips have upright furrows: the net of the skin drawn out tall.
  const upright = texture(fine, vec2(p.x.div(FINE_TILE * 0.75), p.y.div(FINE_TILE * 5))).sub(0.502).mul(2)
  const relief = slope(near, 'xy').mul(grain.x).mul(0.85)
    .add(slope(near, 'zw').mul(grain.y).mul(0.75))
    .add(slope(broad, 'xy').mul(grain.w).mul(0.2))
    .mul(lip.oneMinus())
    .add(vec3(upright.z, 0, 0).mul(lip).mul(wet.oneMinus().mul(0.7).add(0.3)).mul(old.mul(0.5).add(0.9)))

  // Lines that expressions leave, each long and a little wandering, broken here and there.
  const wander = mx_noise_float(vec3(q.x.mul(38), q.y.mul(30), own.x)), broken = mx_noise_float(vec3(q.x.mul(55), q.y.mul(120), own.x.add(7))).mul(0.6).add(0.75).clamp(0, 1)
  // No two lines of a forehead are alike: they lift over the brows, sway, and some hardly show.
  const sway = mx_noise_float(vec3(q.x.mul(17), q.y.mul(24), own.x.add(3))), uneven = mx_noise_float(vec3(q.x.mul(24), q.y.mul(105), own.x.add(11))).mul(1.5).add(0.62).clamp(0, 1)
  const groove = (phase: Float, sharp: number) => phase.sin().mul(0.5).add(0.5).pow(sharp)
  const forehead = groove(q.y.mul(own.y).sub(smoothstep(0.004, 0.032, q.x.abs()).mul(2.6)).add(smoothstep(0.03, 0.055, q.x.abs()).mul(4)).add(sway.mul(2.4)).add(wander.mul(1.1)), 7)
    .mul(uneven)
    .mul(smoothstep(0.047, 0.06, q.y)).mul(smoothstep(0.094, 0.074, q.y)).mul(smoothstep(0.056, 0.026, q.x.abs())).mul(smoothstep(0.05, 0.075, q.z))
  const from = vec2(q.x.abs().sub(corner.x), q.y.sub(corner.y)), far = from.length()
  const crow = groove(atan(from.y, from.x).mul(11).add(wander).add(own.x), 5).mul(smoothstep(0.003, 0.009, far)).mul(smoothstep(0.026, 0.012, far))
    .mul(smoothstep(0, 0.005, from.x)).mul(smoothstep(0.03, 0.05, q.z))
  const frown = groove(q.x.abs().sub(0.0085).add(wander.mul(0.0012)).mul(420).add(Math.PI / 2), 7).mul(smoothstep(0.014, 0.011, q.x.abs())).mul(smoothstep(0.022, 0.03, q.y)).mul(smoothstep(0.05, 0.04, q.y)).mul(smoothstep(0.07, 0.085, q.z))
  const under = groove(from.y.mul(2300).add(from.x.mul(from.x).mul(-5200)).add(wander.mul(1.2)), 3).mul(smoothstep(-0.004, -0.008, from.y)).mul(smoothstep(-0.021, -0.012, from.y))
    .mul(smoothstep(-0.031, -0.024, from.x)).mul(smoothstep(0.006, -0.002, from.x)).mul(smoothstep(0.03, 0.05, q.z)).mul(0.14)
  const purse = groove(q.x.mul(2100).add(wander.mul(2)), 4).mul(smoothstep(0.0195, 0.016, q.y.sub(mouth.y).abs())).mul(smoothstep(0.024, 0.017, q.x.abs())).mul(smoothstep(0.05, 0.08, q.z)).mul(lip.oneMinus()).mul(0.1)
  const collar = groove(q.y.mul(310).add(q.x.mul(q.x).mul(500)).add(wander.mul(1.3)).add(own.x), 26).mul(smoothstep(-0.112, -0.122, q.y)).mul(smoothstep(-0.02, 0.03, q.z)).mul(0.8)
  const lines = forehead.mul(own.z).add(crow.mul(own.w)).add(frown.mul(0.8)).add(under).add(purse.mul(smoothstep(0.45, 0.9, old))).add(collar).mul(broken).mul(smoothstep(0.05, 0.85, old))
  const depth = lines.mul(-0.00028)

  const ragged = blotch.mul(0.00045)
  const spots = moles.map(({ place, tone }) => smoothstep(place.w, place.w.mul(0.5), p.distance(place.xyz).add(ragged)).mul(step(0.00001, place.w)).mul(tone))
  const mole = spots.reduce<Float>((sum, s) => sum.max(s), float(0))
  const raise = depth.add(mole.mul(0.0003))
  material.normalNode = raised(relief.dot(p.dFdx()).add(raise.dFdx()), relief.dot(p.dFdy()).add(raise.dFdy()))

  // Blood and pigment in small uneven patches on top of what each vertex carries.
  const flush = blotch.mul(grain.w.mul(0.5).add(0.5))
  const skin = albedo
    .mul(vec3(flush.mul(0.05).add(1), flush.mul(-0.1).add(1), flush.mul(-0.09).add(1)))
    .mul(pore.mul(grain.x).mul(-0.3).add(1)).mul(lines.mul(vec3(-0.08, -0.13, -0.15)).add(1))
    .mul(mix(vec3(1), upright.w.abs().mul(-0.25).add(1).mul(mix(vec3(1), vec3(0.92, 0.72, 0.74), wet)), lip))
  // Cut hair under the skin: a cool tone, a little denser at the pores.
  const shadow = mix(skin.mul(vec3(0.62, 0.66, 0.72)), hair, 0.25)
  const cover = marks.x.mul(blotch.mul(0.25).add(pore.mul(0.5)).add(0.62)).clamp(0, 1)
  material.colorNode = mix(mix(skin, shadow, cover), albedo.mul(vec3(0.2, 0.12, 0.09)), mole).mul(marks.z.mul(-0.38).add(1))

  material.roughnessNode = float(0.6).sub(grain.z.mul(0.17)).add(blotch.mul(0.07)).add(pore.mul(grain.x).mul(0.2)).add(marks.x.mul(0.08)).sub(lip.mul(0.04)).sub(wet.mul(0.18))
  const open = behindNeck(neck).oneMinus()
  material.clearcoatNode = grain.z.mul(0.1).add(wet.mul(0.18)).add(lip.mul(0.03)).mul(marks.z.oneMinus()).mul(open)
  material.clearcoatRoughnessNode = mix(float(0.36), float(0.2), wet)
  material.specularIntensityNode = marks.z.mul(-0.95).add(1).mul(pore.mul(grain.x).mul(-0.5).add(1)).mul(open)
  material.ior = 1.4
  material.aoNode = marks.z.mul(-0.6).add(1)
  return { material, hair, moles, frame, corner, own, mouth, neck }
}
