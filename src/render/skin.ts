// Skin in TSL: light spreads under the surface, further where it curves more, shine by region, and a relief of pores, furrows and lines of age.
import * as THREE from 'three/webgpu'
import { BRDF_Lambert, F_Schlick, Fn, atan, attribute, cameraWorldMatrix, diffuseColor, diffuseContribution, faceDirection, float, mix, mx_noise_float, normalGeometry, normalView, normalViewGeometry, positionGeometry, positionView, positionViewDirection, reflect, smoothstep, specularColor, specularF90, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { bone } from '../body/skeleton.ts'
import type { Vec3 as At } from '../person/vec.ts'
import { blocker } from './light.ts'
import { offSurface } from './off.ts'
import { COARSE_TILE, FINE_TILE, GRAIN, skinGrain } from '../skin/grain.ts'
import { ACROSS, DOWN, left, reach, scatterTable, SHARPEST } from '../skin/scatter.ts'

let table: THREE.DataTexture | undefined
/** How much light the skin gives back where a lamp stands at this cosine: all three colours alike on flat skin, and past the edge of the shade the more red the more it curves. */
function scattered(cosine: THREE.Node<'float'>): THREE.Node<'vec3'> {
  if (!table) {
    table = new THREE.DataTexture(Uint16Array.from(scatterTable(), THREE.DataUtils.toHalfFloat), ACROSS, DOWN, THREE.RGBAFormat, THREE.HalfFloatType)
    table.magFilter = table.minFilter = THREE.LinearFilter
    table.needsUpdate = true
  }
  const bend = attribute<'vec4'>('color', 'vec4').w.div(SHARPEST)
  // both ends of the table lie in the middle of a texel
  const place = (share: THREE.Node<'float'>, steps: number) => share.clamp(0, 1).mul(steps - 1).add(0.5).div(steps)
  return texture(table, vec2(place(cosine.mul(0.5).add(0.5), ACROSS), place(bend, DOWN))).level(float(0)).rgb
}
/** How far apart pores lie and how long the waves of uneven skin are, metres: half of the relief of each tile is wider than this. */
const PORES = 0.0007, WAVES = 0.0039

class SkinLightingModel extends THREE.PhysicalLightingModel {
  skull: ReturnType<typeof blocker>
  haired: THREE.Node<'float'>
  even: THREE.Node<'vec3'>
  constructor({ skull, haired, evenNode }: SkinMaterial) {
    super(true)
    this.skull = skull
    this.haired = haired
    this.even = evenNode
  }

  direct(input: Parameters<THREE.PhysicalLightingModel['direct']>[0], builder: THREE.NodeBuilder) {
    const toLamp = input.lightDirection as THREE.Node<'vec3'>
    const marks = attribute<'vec4'>('marks', 'vec4')
    const past = this.skull.onSkin({ direction: toLamp, facing: normalView.dot(toLamp), haired: this.haired, scalp: smoothstep(0.35, 0.8, marks.x), ear: smoothstep(0.7, 0.95, marks.y), cavity: marks.z })
    const light = { ...input, lightColor: (input.lightColor as THREE.Node<'vec3'>).mul(past) } as typeof input
    const { lightDirection, lightColor, reflectedLight } = light as unknown as { lightDirection: THREE.Node<'vec3'>; lightColor: THREE.Node<'vec3'>; reflectedLight: { directDiffuse: THREE.Node<'vec3'>; directSpecular: THREE.Node<'vec3'> } }
    // Seen at a low angle even dull skin would mirror the lamp behind it as a white line or a grey bloom: most of that is left out, and its light in the colour of the skin stays.
    const shine = [reflectedLight.directSpecular, this.clearcoatSpecularDirect as THREE.Node<'vec3'>], before = shine.map((s) => s.toVar()), kept = this.skull.behind(toLamp).mul(-0.8).add(1), others = reflectedLight.directDiffuse.toVar()
    super.direct(light, builder)
    shine.forEach((s, i) => s.assign(mix(before[i], s, kept)))
    // Only the shine sees every pore. Light that has been under the skin comes out over the finest relief as if most of it were not there, red more so than blue.
    const nl = normalView.dot(lightDirection), given = mix(scattered(this.even.dot(lightDirection)), scattered(nl), vec3(...left(PORES)))
    const mirrored = F_Schlick({ f0: specularColor, f90: specularF90, dotVH: positionViewDirection.dot(lightDirection.add(positionViewDirection).normalize()).clamp() }) as unknown as THREE.Node<'vec3'>
    const skin = lightColor.mul(given).mul(BRDF_Lambert({ diffuseColor: diffuseContribution }) as unknown as THREE.Node<'vec3'>).mul(mirrored.oneMinus())
    const through = positionViewDirection.dot(lightDirection.negate()).clamp(0, 1).pow(3).add(nl.negate().clamp(0, 1).mul(0.35))
    const blood = vec3(0.9, 0.22, 0.1).mul(attribute<'vec4'>('marks', 'vec4').y).mul(through).mul(0.35)
    reflectedLight.directDiffuse.assign(others.add(skin).add(lightColor.mul(diffuseColor.rgb).mul(blood).mul(1 / Math.PI)))
  }
}

export class SkinMaterial extends THREE.MeshPhysicalNodeMaterial {
  skull = blocker()
  /** 1 when hair stands on the scalp */
  haired = uniform(0)
  receivedShadowPositionNode = offSurface()
  /** How far red light spreads below the surface beyond what green does, metres: the shadows of the studio end in that colour on this material. */
  under = Math.sqrt(reach[0] ** 2 - reach[1] ** 2)
  /** The normal in the view as light under the skin meets it: with lines and moles, half of the waves and no pores. */
  evenNode = normalViewGeometry as THREE.Node<'vec3'>
  setupLightingModel() {
    return new SkinLightingModel(this)
  }
}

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
  const flat = normalViewGeometry as Vec3, r1 = up.cross(flat), r2 = flat.cross(across)
  const det = across.dot(r1).mul(faceDirection)
  return det.abs().mul(flat).sub(det.sign().mul(dx.mul(r1).add(dy.mul(r2)))).normalize()
})

/** The lines of a palm as arcs, in lengths of the palm from the wrist: towards the fingers, then towards the thumb. */
const PALM: { centre: [number, number]; radius: number; middle: [number, number]; ends: number; deep: number }[] = [
  { centre: [1.398, -0.479], radius: 0.587, middle: [-0.924, 0.382], ends: 0.845, deep: 0.75 },
  { centre: [-0.328, 0.274], radius: 1.098, middle: [0.928, -0.373], ends: 0.962, deep: 0.8 },
  { centre: [0.391, 0.482], radius: 0.483, middle: [0.05, -0.999], ends: 0.694, deep: 1 },
]

export function skinMaterial() {
  const material = new SkinMaterial()
  const hair = uniform(new THREE.Color(0x201510))
  // A person's own dark marks: x, y, z and radius in metres, radius 0 is none; and how dark each is.
  const moles = Array.from({ length: 5 }, () => ({ place: uniform(new THREE.Vector4()), tone: uniform(0) }))
  const p = positionGeometry // the rest pose, so nothing swims when the body moves
  // Lines of age: the head frame's origin with how old the skin is, the outer corner of the left eye, what is this person's own.
  const frame = uniform(new THREE.Vector4()), corner = uniform(new THREE.Vector3()), own = uniform(new THREE.Vector4())
  const mouth = uniform(new THREE.Vector3())
  // How deep an expression folds the skin now: forehead, between the brows, beside the eyes, and from the nose to the corner of the mouth. The wing of the left nostril and the left corner of the mouth, both from the origin of the head.
  const folds = uniform(new THREE.Vector4()), wing = uniform(new THREE.Vector3(9, 9, 9)), lipEnd = uniform(new THREE.Vector3(9, 9, 9))
  // The left hand at rest: its wrist and the length of its palm, the way to the fingers and the way to the thumb. The right one mirrors it.
  const hand = { wrist: uniform(new THREE.Vector4(9, 9, 9, 1)), along: uniform(new THREE.Vector3(1, 0, 0)), across: uniform(new THREE.Vector3(0, 1, 0)) }
  const q = p.sub(frame.xyz), old = frame.w

  // stubble, thin, cavity, lip; then pores, lines, oil, uneven
  const marks = attribute<'vec4'>('marks', 'vec4'), grain = attribute<'vec4'>('grain', 'vec4')
  const albedo = attribute<'vec4'>('color', 'vec4').xyz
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
  const pores = slope(near, 'xy').mul(grain.x).mul(0.85).add(slope(near, 'zw').mul(grain.y).mul(0.75)).mul(lip.oneMinus())
  const waves = slope(broad, 'xy').mul(grain.w).mul(0.2)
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
  const collar = groove(q.y.mul(310).add(q.x.mul(q.x).mul(500)).add(wander.mul(1.3)).add(own.x), 26).mul(smoothstep(-0.112, -0.122, q.y)).mul(smoothstep(-0.19, -0.17, q.y)).mul(smoothstep(0.075, 0.055, q.x.abs())).mul(smoothstep(-0.02, 0.03, q.z)).mul(0.8)
  // From above the wing of the nose around the corner of the mouth: a shallow bow, widest in the middle and gone at both ends.
  const top = vec2(wing.x.add(0.0035), wing.y.add(0.003)), way = vec2(lipEnd.x.add(0.0085), lipEnd.y.sub(0.002)).sub(top), reached = vec2(q.x.abs(), q.y).sub(top), down = reached.dot(way).div(way.dot(way)), beside = reached.x.mul(way.y).sub(reached.y.mul(way.x)).div(way.length()).add(down.mul(down.oneMinus()).mul(0.012)).add(wander.mul(0.0006))
  const cheek = smoothstep(0.0022, 0, beside.abs()).mul(smoothstep(0, 0.3, down)).mul(smoothstep(1.05, 0.7, down)).mul(smoothstep(0.04, 0.06, q.z))
  // What the years have folded stays; an expression folds young skin less deeply than old.
  const years = smoothstep(0.05, 0.85, old), now = (much: Float) => years.add(much.mul(years.mul(0.35).add(0.5)))
  const lines = forehead.mul(own.z).mul(now(folds.x)).add(crow.mul(own.w).mul(now(folds.z))).add(frown.mul(0.8).mul(now(folds.y))).add(under.add(purse.mul(smoothstep(0.45, 0.9, old))).add(collar).mul(years)).add(cheek.mul(folds.w).mul(years.mul(0.4).add(0.45))).mul(broken)
  // The palm folds along three curves, which end before the wrist.
  const side = vec3(p.x.sign(), 1, 1), reach = p.mul(side).sub(hand.wrist.xyz).div(hand.wrist.w), onPalm = vec2(reach.dot(hand.along), reach.dot(hand.across)).add(wander.mul(0.012))
  const inside = smoothstep(0.15, 0.55, normalGeometry.mul(side).dot(hand.along.cross(hand.across))).mul(smoothstep(1.3, 1.2, reach.length()))
  const palm = PALM.map(({ centre, radius, middle, ends, deep }) => {
    const out = onPalm.sub(vec2(...centre)), long = out.length()
    return smoothstep(0.017, 0.002, long.sub(radius).abs()).mul(smoothstep(ends, ends + (1 - ends) * 0.4, out.dot(vec2(...middle)).div(long))).mul(deep)
  }).reduce<Float>((sum, s) => sum.max(s), float(0)).mul(inside)
  const depth = lines.mul(-0.00028).sub(palm.mul(0.0003))

  // Each mole is a low round dome that fades out into the skin; on a small picture it widens to the size of a pixel instead of breaking into squares.
  const pixel = p.fwidth().length(), wobble = blotch.mul(0.35).add(1)
  const domes = moles.map(({ place, tone }) => {
    const out = p.sub(place.xyz), long = out.length().max(1e-6), wide = place.w.mul(0.65).add(pixel), t = place.w.add(pixel.mul(0.5)).sub(long.mul(wobble)).div(wide).clamp(0, 1), there = step(0.00001, place.w)
    return { cover: t.mul(t).mul(t.mul(-2).add(3)).mul(there), tone, slope: out.div(long).mul(t.mul(t.oneMinus()).mul(place.w.div(wide)).mul(tone).mul(there).mul(-0.9)) }
  })
  const mole = domes.reduce<Float>((sum, { cover }) => sum.max(cover), float(0)), toned = domes.reduce<Float>((sum, { cover, tone }) => sum.max(cover.mul(tone)), float(0))
  const steep = domes.reduce<Vec3>((sum, { slope }) => sum.add(slope), vec3(0)), over = (slope: Vec3) => raised(slope.dot(p.dFdx()).add(depth.dFdx()), slope.dot(p.dFdy()).add(depth.dFdy())) as Vec3
  material.normalNode = over(steep.add(waves).add(pores))
  material.evenNode = over(steep.add(waves.mul(left(WAVES)[1])))

  // Blood and pigment in small uneven patches on top of what each vertex carries.
  const flush = blotch.mul(grain.w.mul(0.5).add(0.5))
  const skin = albedo
    .mul(vec3(flush.mul(0.05).add(1), flush.mul(-0.1).add(1), flush.mul(-0.09).add(1)))
    .mul(pore.mul(grain.x).mul(-0.3).add(1)).mul(lines.mul(vec3(-0.08, -0.13, -0.15)).add(1)).mul(palm.mul(vec3(-0.16, -0.3, -0.32)).add(1))
    .mul(mix(vec3(1), upright.w.abs().mul(-0.25).add(1).mul(mix(vec3(1), vec3(0.92, 0.72, 0.74), wet)), lip))
  // Cut hair under the skin: a cool tone, a little denser at the pores.
  const shadow = mix(skin.mul(vec3(0.62, 0.66, 0.72)), hair, 0.25)
  const cover = marks.x.mul(blotch.mul(0.25).add(pore.mul(0.5)).add(0.62)).clamp(0, 1)
  material.colorNode = mix(mix(skin, shadow, cover), albedo.mul(mix(vec3(0.72, 0.5, 0.4), vec3(0.2, 0.12, 0.09), toned)), mole.mul(toned.mul(0.3).add(0.7))).mul(marks.z.mul(-0.38).add(1))

  // Below the jaw the skin has little oil: it is duller there than on the face. A quick change from one to the other would show as an edge in the light.
  const dull = smoothstep(0.3, 0, grain.z)
  material.roughnessNode = float(0.6).add(dull.mul(0.1)).sub(grain.z.mul(0.17)).add(blotch.mul(0.07)).add(pore.mul(grain.x).mul(0.2)).add(marks.x.mul(0.08)).sub(lip.mul(0.06))
  // The lower edge of the jaw, seen at a grazing angle, does not mirror what the neck stands in front of. Skin that faces up has the open room before it.
  // Skin is rough: what it mirrors lies spread between the mirrored view and straight ahead of it.
  // Straight down stands the body itself, whichever way the mirrored view leans.
  const mirrored = reflect(positionViewDirection.negate(), normalView).add(normalView).normalize() as Vec3
  const beneath = smoothstep(-0.5, -0.85, cameraWorldMatrix.mul(vec4(mirrored, 0)).y)
  const blocked = material.skull.open(mirrored).oneMinus().max(beneath)
  // Neck, chest and shirt still give a little light back.
  const open = blocked.mul(smoothstep(0, -0.3, normalGeometry.y)).mul(0.85).oneMinus()
  material.clearcoatNode = grain.z.mul(0.1).add(lip.mul(0.04)).mul(marks.z.oneMinus()).mul(open)
  material.clearcoatRoughness = 0.35
  material.specularIntensityNode = marks.z.mul(-0.95).add(1).mul(pore.mul(grain.x).mul(-0.5).add(1)).mul(dull.mul(-0.45).add(1)).mul(open)
  material.ior = 1.4
  material.aoNode = marks.z.mul(-0.6).add(1)
  return {
    material, hair, moles, frame, corner, own, mouth, folds, wing, lipEnd,
    /** where the hands are, from the joints of the body at rest */
    hold(rest: At[]) {
      const at = (name: string) => new THREE.Vector3(...rest[bone(name)]), wrist = at('hand_l'), along = at('middle_01_l').sub(wrist), across = at('index_01_l').sub(at('pinky_01_l'))
      hand.wrist.value.set(...wrist.toArray(), along.length())
      hand.along.value.copy(along.normalize())
      hand.across.value.copy(across.addScaledVector(hand.along.value, -across.dot(hand.along.value)).normalize())
    },
  }
}
