/** Shirt and trousers on a person: shaped on the processor when a pose bends them anew and carried by the bones until then, with folds, stitching and knit in the shading. */
import * as THREE from 'three/webgpu'
import { atan, attribute, faceDirection, float, Fn, mix, normalView, normalViewGeometry, positionLocal, positionView, smoothstep, step, texture, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl'
import { SHOE_VERTICES } from '../body/shoe.ts'
import { copied, forward, skinMatrices, type Pose, type World } from '../body/pose.ts'
import { closeShirt, garmentLevels, layerLevels, reducedCloth } from '../clothes/levels.ts'
import { PATTERNS, type PatternName } from '../character/lists.ts'
import { resizeShoes, type Layer } from '../clothes/footwear.ts'
import { legOpening, neckBones, neckFold } from '../clothes/finish.ts'
import { separate, underShorts } from '../clothes/bend.ts'
import { grainOf, grainPlanes, shoulderCourse, sleeves } from '../clothes/grain.ts'
import { vertexNormals } from '../person/part.ts'
import { at as joint, everyShare, type Garment } from '../clothes/drape.ts'
import { BENDING, facing, fitter, moving, partOf, type Moves, type Part } from '../clothes/moves.ts'
import { creased, tailoring, type Outfit } from '../clothes/outfit.ts'
import { SHIRTS, TROUSERS } from '../clothes/colors.ts'
import { atOnce } from '../clothes/ride.ts'
import { BREAK, HIGH, SEAM, STILL, WIDE, type Live, type Relief } from '../clothes/relief.ts'
import type { SampledPose } from '../human/mind.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Onto } from '../levels/thin.ts'
import { turned, type SkinMesh } from './bodyMesh.ts'
import { boned } from './boned.ts'
import { stacked, type Level } from './levels.ts'
import { behind, pastTrunk } from './light.ts'
import { offSurface } from './off.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

const TURN = 2 * Math.PI

/** The shaded normal for a surface raised by a height whose change across the screen is known (Mikkelsen 2010). */
const raised = Fn(([dx, dy]: [F, F]) => {
  const across = positionView.dFdx(), up = positionView.dFdy(), r1 = up.cross(normalView), r2 = normalView.cross(across), det = across.dot(r1).mul(faceDirection)
  return det.abs().mul(normalView).sub(det.sign().mul(dx.mul(r1).add(dy.mul(r2)))).normalize()
})

/** Height of the cloth over its triangles, metres, at a place at rest and `edge` metres from the nearest seamed hem. */
type Height = (at: V3, edge: F, trunk: F) => F
const stitched: Height = (_, edge) => {
  const d = edge.sub(SEAM).div(0.0016)
  return d.mul(d).negate().exp().mul(-0.0011).add(smoothstep(SEAM - 0.002, SEAM + 0.001, edge).oneMinus().mul(0.0004)) as F
}
/** `shareAt` for a shader, with numbers that change from frame to frame. */
function living() {
  const arms = uniform(new THREE.Vector4(...STILL.slice(0, 4))), sides = uniform(new THREE.Vector4(...STILL.slice(4)))
  const left = (at: V3) => smoothstep(-0.05, 0.05, at.x), of = (a: F, b: F, t: F) => mix(b, a, t) as F
  return {
    pit: (at: V3, axis: F) => { const front = smoothstep(-0.04, 0.04, at.z.sub(axis)) as F; return of(of(arms.x as F, arms.y as F, front), of(arms.z as F, arms.w as F, front), left(at) as F) },
    waist: (at: V3) => of(sides.x as F, sides.y as F, left(at) as F),
    shoe: (at: V3) => of(sides.z as F, sides.w as F, left(at) as F),
    set(live: Live) { arms.value.set(live[0], live[1], live[2], live[3]); sides.value.set(live[4], live[5], live[6], live[7]) },
  }
}
type Living = ReturnType<typeof living>
function folded(live: Living): { height: Height; set(relief: Relief): void; dispose(): void } {
  const low = uniform(0), high = uniform(1), axis = uniform(0), map = new THREE.DataTexture(new Uint16Array(WIDE * HIGH * 2), WIDE, HIGH, THREE.RGFormat, THREE.HalfFloatType)
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = map.minFilter = THREE.LinearFilter
  const height: Height = (at, edge, trunk) => {
    const both = texture(map, vec2(atan(at.x, at.z.sub(axis)).div(TURN).add(0.5), at.y.sub(low).div(high.sub(low)))).level(float(0))
    return both.x.mul(live.pit(at, axis)).add(both.y.mul(live.waist(at))).mul(trunk).add(stitched(at, edge, trunk)) as F
  }
  return {
    height, dispose: () => map.dispose(),
    set(relief) {
      ;[low.value, high.value, axis.value] = [relief.low, relief.high, relief.axis]
      const to = map.image.data as Uint16Array
      relief.heights.forEach((h, i) => (to[i] = THREE.DataUtils.toHalfFloat(h)))
      map.needsUpdate = true
    },
  }
}
/** `leg` holds the height of the hem, the depth of the ankle and how far out it is. */
const broken = (leg: THREE.UniformNode<'vec3', THREE.Vector3>, live: Living): Height => (at, edge, trunk) => {
  const own = (k: keyof typeof BREAK.left) => mix(float(BREAK.right[k]), float(BREAK.left[k]), step(0, at.x)), out = at.x.abs().sub(leg.z)
  const q = at.y.sub(leg.x).sub(own('up')).add(out.mul(own('tilt'))).sub(out.mul(out).mul(own('sag'))).div(BREAK.width), bell = (middle: number, wide: number) => q.sub(middle).pow2().div(-wide).exp()
  return smoothstep(-0.02, 0.05, at.z.sub(leg.y)).mul(own('depth')).mul(bell(0, 1).sub(bell(-1.6, 0.8).mul(0.7)).add(bell(3.2, 1.7).mul(own('over')))).mul(live.shoe(at)).add(stitched(at, edge, trunk)) as F
}

/** Share of the light of the room that reaches the inside of the cloth. */
const INSIDE = 0.3, outside = step(0, faceDirection)

/** The rim casts no shadow, so it would light the inside of the cloth, a seam on the side that is turned away, and a crease in front of the trunk. */
class ClothMaterial extends THREE.MeshPhysicalNodeMaterial {
  print = uniform(0)
  past?: ReturnType<typeof pastTrunk>
  setupLightingModel() {
    const model = super.setupLightingModel(), direct = model.direct.bind(model)
    model.direct = (input, builder) => {
      const lamp = input.lightDirection as V3, turned = smoothstep(0, 0.12, normalViewGeometry.dot(lamp)), reached = outside.mul(turned).mul(this.past?.(lamp) ?? 1)
      return direct({ ...input, lightColor: (input.lightColor as V3).mul(mix(1, reached, behind(lamp))) }, builder)
    }
    return model
  }
}

const WHITE = new THREE.Color(0xffffff)
/** Gives cloth a color. It is a value that the shader reads, so cloth of every color shares one shader, and a new color shows in the next picture. */
export function colorCloth({ color, sheenColor }: THREE.MeshPhysicalNodeMaterial, to: THREE.ColorRepresentation): void {
  sheenColor.copy(color.set(to)).lerp(WHITE, 0.35)
}

/** Coverage of a stripe integrated over a pixel. Beyond the last visible repeat it becomes the mean. */
function stripe(coordinate: F, repeat: number, width: number, turns = 0) {
  const phase = coordinate.div(repeat)
  // At the back of a tube the phase jumps by exactly one circumference.
  const arc = (d: F) => d.abs().min(d.abs().sub(turns).abs())
  const span = turns ? arc(phase.dFdx()).add(arc(phase.dFdy())) : phase.fwidth()
  const half = span.max(0.0001).mul(0.5)
  const distance = phase.add(0.5).fract().sub(0.5).abs()
  return mix(smoothstep(float(width / 2).sub(half), half.add(width / 2), distance).oneMinus(), width, smoothstep(0.18, 0.5, half))
}

const printIndex = () => uniform(0)
const shoePrints = new WeakMap<THREE.MeshStandardNodeMaterial, { index: ReturnType<typeof printIndex>; axis: ReturnType<typeof printIndex> }>()

function footAxis(geometry: THREE.BufferGeometry, original: boolean) {
  const p = geometry.getAttribute('position')
  let sum = 0
  const first = original ? p.count - 2 * SHOE_VERTICES : 0
  for (let i = first; i < p.count; i++) sum += Math.abs(p.getX(i))
  return sum / (p.count - first)
}

function shoeAngle(p: V3, axis: F) {
  // Around the instep in front, around the ankle at the back.
  return atan(p.x.abs().sub(axis), mix(p.z, p.y.sub(0.022), smoothstep(0.04, 0.1, p.z)))
}

/** The original shoe shares the body's position attribute. It needs no extra skin attribute. */
export function printShoe(material: THREE.MeshStandardNodeMaterial, geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, pattern?: PatternName) {
  material.color.set(color)
  let print = shoePrints.get(material)
  if (!print && pattern) {
    print = { index: printIndex(), axis: uniform(0) }
    shoePrints.set(material, print)
    const p = attribute<'vec3'>('position', 'vec3')
    material.colorNode = printed(material, print.index, shoeAngle(p, print.axis), 6, p.z.mul(2.4))
    material.needsUpdate = true
  }
  if (print) {
    print.index.value = pattern ? PATTERNS.indexOf(pattern) + 1 : 0
    if (pattern) print.axis.value = footAxis(geometry, true)
  }
}

function printed(material: THREE.MeshStandardNodeMaterial, style: ReturnType<typeof printIndex>, angle: F, repeats: number, y: F, grain?: THREE.Node<'vec4'>, plain: F = float(0), legs = false, long = false) {
  const ink = uniform(material.color)
  const bars = (theta: F, n: number, v: F, across?: F, along = v) => {
    const u = across ?? theta.mul(n * 0.061 / TURN)
    const broad = stripe(v, 0.064, 0.2).mul(0.83).add(stripe(v.add(0.014), 0.064, 0.04).mul(0.64))
    const plaid = (a: F, wrap = 0) => stripe(a, 0.061, 0.32, wrap).mul(0.31).add(stripe(a.add(0.016), 0.061, 0.046, wrap).mul(0.55))
    const checks = plaid(u, across ? 0 : n).add(plaid(along)).min(1)
    const block = stripe(v.sub(0.131 * 0.425), 0.425, 0.262).oneMinus().mul(0.66)
    return broad.mul(style.equal(1).toFloat()).add(checks.mul(style.equal(2).toFloat())).add(block.mul(style.equal(3).toFloat()))
  }
  let amount: F
  if (grain) {
    const panel = step(0.5, grain.z), length = long ? float(0) : legs ? y : mix(y, grain.x, panel)
    const plane = attribute<'vec4'>('course', 'vec4')
    let correction = plane.xyz.dot(positionLocal).add(plane.w).sub(length).mul(0.5).clamp(-0.002, 0.002)
    if (!legs) correction = correction.mul(smoothstep(long ? 0.55 : 0.06, long ? 1.05 : 0.32, grain.z.sub(0.5).abs()))
    if (legs) amount = bars(angle, repeats, y.add(correction))
    else {
      // Keep columns parallel on the chest and back. Only the side
      // panels wrap around the body, where depth replaces width.
      const rest = attribute<'vec3'>('rest', 'vec3')
      const along = attribute<'vec3'>('cut', 'vec3').y
      const side = smoothstep(0.1, 0.19, rest.x.abs()).mul(smoothstep(0, 0.045, along.sub(y)).oneMinus())
      const around = side.mul(float(0.1).sub(rest.z.abs()).max(0))
      const across = rest.x.add(rest.x.sign().mul(around))
      amount = bars(angle, repeats, y.add(correction), across, along.add(correction))
      // Filter each panel before crossing the armhole. Derivatives of a
      // mixed coordinate would average out the pattern along the seam.
      let course = grain.x.add(correction)
      if (long) {
        // At a grazing angle the ray hits the chord of the sleeve. Trace it
        // out to the interpolated radius before reading the stripe.
        const radial = vec2(grain.w.add(1), grain.y).length()
        const ray = positionView.normalize().negate()
        const slope = transformNormalToView(plane.xyz).dot(ray)
        const depth = varying(radial).sub(radial).div(normalViewGeometry.dot(ray).max(0.25))
        course = course.add(depth.mul(slope).clamp(-0.005, 0.005).mul(smoothstep(0.55, 0.95, grain.z)))
      }
      const sleeve = bars(atan(grain.w.add(1), grain.y), 6, course)
      amount = mix(amount, sleeve, panel)
    }
    amount = amount.mul(plain.oneMinus())
  } else amount = bars(angle, repeats, y)
  const bright = ink.rgb.dot(vec3(0.2126, 0.7152, 0.0722))
  const second = mix(ink.mul(0.48).add(vec3(0.53, 0.48, 0.4)), ink.mul(0.27), smoothstep(0.16, 0.42, bright))
  return mix(ink, second, amount)
}

/** Dye and pattern are uniforms. Changing either keeps the mesh and all the learned poses. */
export function printCloth(material: THREE.MeshPhysicalNodeMaterial, to: THREE.ColorRepresentation, pattern?: PatternName) {
  colorCloth(material, to)
  if (material instanceof ClothMaterial) material.print.value = pattern ? PATTERNS.indexOf(pattern) + 1 : 0
}

function woven(color: number, height: Height, turned: boolean, legs = false): ClothMaterial {
  const material = new ClothMaterial({ roughness: 0.92, side: THREE.DoubleSide, sheen: 0.35, sheenRoughness: 0.55 })
  colorCloth(material, color)
  material.specularIntensity = 0.5
  const at = attribute<'vec3'>('rest', 'vec3'), cut = attribute<'vec3'>('cut', 'vec3'), edge = cut.x
  const grain = attribute<'vec4'>('grain', 'vec4'), trunk = varying(smoothstep(0.1, 0.5, grain.z).oneMinus())
  const seam = (at: V3, edge: F, trunk: F) => {
    if (!turned) return height(at, edge, trunk)
    const roll = edge.sub(0.008).div(0.008).pow2().negate().exp().mul(0.0018)
    return height(at, edge, trunk).add(roll) as F
  }
  const here = seam(at, edge, trunk).toVar()
  const step = (d: 'dFdx' | 'dFdy') => seam(at.add(at[d]()) as V3, edge.add(edge[d]()) as F, trunk.add(trunk[d]()) as F).sub(here) as F
  // the turned-in cloth has no relief
  material.normalNode = mix(normalView, raised(step('dFdx'), step('dFdy')) as V3, cut.z).normalize()
  // Threads run along the two directions that the cloth lies in. The weave fades from four pixels a thread to two: finer than that it would draw waves that are not in the cloth.
  const thread = at.mul(TURN / 0.0016), facing = at.dFdx().cross(at.dFdy()).normalize().abs().pow(8).toVar(), wave = thread.sin().toVar(), fast = thread.fwidth().toVar()
  const seen = (a: F, b: F) => smoothstep(TURN / 4, TURN / 2, a.add(b)).oneMinus()
  const weave = facing.x.mul(wave.y).mul(wave.z).mul(seen(fast.y, fast.z)).add(facing.y.mul(wave.x).mul(wave.z).mul(seen(fast.x, fast.z))).add(facing.z.mul(wave.x).mul(wave.y).mul(seen(fast.x, fast.y))).div(facing.x.add(facing.y).add(facing.z))
  // Cuts get their own wardrobe. The plain one never needs the extra
  // seams, ribbing, band relief or turned cuff of a long sleeve or shorts.
  let plain: F = float(0), light = weave.mul(0.06).oneMinus()
  if (turned) {
    const turn = smoothstep(0.018, 0.022, edge).oneMinus()
    const shade = smoothstep(0, 0.004, edge.sub(0.021).abs()).oneMinus()
    light = light.sub(turn.mul(0.18)).sub(shade.mul(0.23))
    if (legs) {
      const middle = smoothstep(0.0023, 0.0038, at.x.abs()).oneMinus().mul(grain.w).mul(material.print.greaterThan(0).toFloat())
      const stitch = middle.mul(stripe(at.y, 0.0042, 0.62)).mul(smoothstep(0.0001, 0.0009, at.x.abs().sub(0.002).abs()).oneMinus())
      plain = middle
      light = light.mul(float(1).sub(middle.mul(0.36)).add(stitch.mul(0.45)))
    } else {
      const cuff = smoothstep(0.044, 0.046, edge).oneMinus().mul(smoothstep(0.4, 0.6, grain.w.negate()))
      const collar = smoothstep(0.9, 0.99, grain.w)
      const ribs = stripe(atan(at.x, at.z), TURN / 105, 0.44, 105).mul(collar).add(stripe(atan(grain.w.add(1), grain.y), TURN / 60, 0.48, 60).mul(cuff))
      const armhole = smoothstep(0.002, 0.018, grain.z.sub(0.5).abs()).oneMinus()
      const ridge = smoothstep(0.037, 0.045, edge).mul(cuff).mul(0.29)
      plain = cuff.add(collar)
      light = light.sub(ribs.mul(0.21)).sub(ridge).sub(armhole.mul(0.29))
    }
  }
  material.colorNode = printed(material, material.print, legs ? atan(grain.y, grain.x) : atan(at.x, at.z), legs ? 10 : 18, at.y, grain, plain, legs, turned && !legs).mul(light)
  material.receivedShadowPositionNode = offSurface()
  // from inside, the cloth sees little but itself and the body
  material.aoNode = mix(INSIDE, 1, outside)
  return material
}

/** What is drawn of a garment close by: `worn` of its `indices`, turned the way it faces where its points lie. */
export interface Drawn { positions: Float32Array; indices: Uint32Array; worn: Uint32Array }
/** Corners that the reduced versions may have more of than on the body before, for each a hundredth of all. */
const ROOM = 0.01

function sheet(g: Garment, wornBy: Outfit, indices: Uint32Array, material: THREE.Material, skeleton: THREE.Skeleton, ontos: Uint16Array[]) {
  const geometry = new THREE.BufferGeometry(), count = g.positions.length / 3
  const position = new THREE.BufferAttribute(new Float32Array(g.positions), 3).setUsage(THREE.DynamicDrawUsage), normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(g.positions), 3))
  const grain = grainOf(g, wornBy.rest, g === wornBy.shirt && wornBy.long, g === wornBy.trousers)
  if (g === wornBy.trousers) for (let v = 0; v < count; v++) {
    grain[v * 4 + 3] = 0.8 * THREE.MathUtils.smoothstep(g.positions[3 * v + 1] - wornBy.trousers.fork, -0.018, 0.018)
  }
  const armholes = g === wornBy.shirt && wornBy.long ? sleeves(g, wornBy.rest, grain) : undefined
  const fibers = new THREE.BufferAttribute(grain, 4)
  if (armholes) fibers.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('grain', fibers)
  const course = grainPlanes(g.positions, grain, !!armholes)
  const plane = new THREE.BufferAttribute(course.planes, 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('course', plane)
  // The sleeve boundary is already in grain.z. Reuse its old channel for plaid.
  const shoulder = wornBy.rest[joint('upperarm_l')]
  const cut = new Float32Array(count * 3)
  for (let v = 0; v < count; v++) {
    cut[3 * v] = g.fromEdge[v]
    if (g === wornBy.shirt) cut[3 * v + 1] = shoulderCourse(g.positions[3 * v + 1], g.positions[3 * v + 2], shoulder)
    cut[3 * v + 2] = +(v < g.outer)
  }
  geometry.setAttribute('cut', new THREE.BufferAttribute(cut, 3))
  boned(geometry, g.skinIndex, g.skinWeight)
  if (ontos.some((onto) => onto.length !== g.positions.length / 3)) throw new Error('The levels were made for clothes of another cut: run tools/levels/bake.ts again.')
  const cutOf = ({ positions, indices, worn }: Drawn) => { const like = { ...g, positions, indices }; return { like, lists: [g === wornBy.shirt ? closeShirt(wornBy) : worn, ...reducedCloth(like, worn, ontos, g === wornBy.shirt && wornBy.long)], face: facing(like), parts: [] as (Part | undefined)[] } }
  const own = cutOf({ ...g, worn: indices }), others = new Map<Uint32Array, typeof own>(), stack = stacked(geometry, own.lists.map((list) => [list]), Math.ceil(own.lists.length * (g.indices.length * (1 + ROOM) - indices.length)))
  let now = own, level: Level = 0, part: Part | undefined
  const show = (next: Level) => {
    level = next
    stack.show(level)
    part = level && now.lists[level] ? (now.parts[level] ??= partOf(now.like, now.lists[level])) : undefined
  }
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.bind(skeleton, new THREE.Matrix4())
  return {
    mesh,
    /** the normals of what only another version draws come with the next `move` */
    show,
    /** Draws the same points with the triangles of somebody else, or with its own again. */
    drawAs(cut?: Drawn) {
      if (cut && !others.has(cut.worn)) others.set(cut.worn, cutOf(cut))
      const next = cut ? others.get(cut.worn)! : own
      if (next === now || !stack.change(next.lists.map((list) => [list]))) return
      now = next
      show(level)
    },
    move(cloth: Float32Array, matrices: Float64Array, world: World) {
      position.array.set(cloth)
      const posed = now.face(cloth, matrices, normal.array as Float32Array, part)
      if (armholes) {
        armholes(posed, world)
        fibers.needsUpdate = true
      }
      if (material instanceof ClothMaterial && material.print.value) {
        course.fit(posed, now.lists[level] ?? now.lists[0])
        plane.needsUpdate = true
      }
      position.needsUpdate = normal.needsUpdate = true
    },
  }
}

function layerDye(slot: Layer['slot']) {
  const material = new ClothMaterial({ roughness: slot === 'shoes' ? 0.88 : 0.92, side: THREE.DoubleSide })
  material.specularIntensity = slot === 'shoes' ? 0.18 : 0.36
  const here = attribute<'vec3'>('rest', 'vec3'), trim = attribute<'vec3'>('trim', 'vec3')
  const sock = slot === 'socks'
  const axis = uniform(0)
  const around = sock ? atan(trim.x, trim.y) : shoeAngle(here, axis)
  const dyed = printed(material, material.print, around, sock ? 5 : 6, sock ? here.y.mul(1.6) : here.z.mul(2.4))
  const cap = smoothstep(0, 0.0015, trim.z).mul(smoothstep(0.15, 0.25, trim.z).oneMinus())
  const color = sock ? dyed : mix(dyed, dyed.mul(0.64), cap)
  const thread = stripe(around, TURN / 88, 0.36, 88)
  const seam = sock ? smoothstep(0.03, 0.032, trim.z).oneMinus().mul(thread.mul(0.28).add(0.055))
    .add(smoothstep(0.0001, 0.0014, trim.z.sub(0.032).abs()).oneMinus().mul(0.27)) :
    smoothstep(0.0004, 0.0016, trim.z.add(0.005).abs()).oneMinus().mul(0.28)
      .add(smoothstep(0.0002, 0.001, trim.z.sub(0.003).abs()).oneMinus().mul(stripe(here.x, 0.004, 0.7)).mul(0.46))
  const rib = sock ? smoothstep(0.03, 0.032, trim.z).oneMinus() : float(0)
  material.colorNode = (sock ? mix(color, uniform(material.color), rib) : mix(color, vec3(0.98, 0.91, 0.78), trim.y).mul(trim.x)).mul(seam.oneMinus())
  material.receivedShadowPositionNode = offSurface()
  return { material, axis }
}

/** Separate layer meshes share the skeleton. Only anchored layers read the live displacement of the skin. */
function layerMesh(layer: Layer, skeleton: THREE.Skeleton, wear: Wardrobe) {
  const { material, axis } = wear.dye(layer.slot)
  const geometry = new THREE.BufferGeometry(), rest = layer.positions
  const position = new THREE.BufferAttribute(rest.slice(), 3)
  geometry.setAttribute('position', position)
  geometry.setAttribute('rest', new THREE.BufferAttribute(rest, 3))
  geometry.setAttribute('trim', new THREE.BufferAttribute(layer.trim, 3))
  boned(geometry, layer.skinIndex, layer.skinWeight)
  const stack = stacked(geometry, layerLevels(layer).map((list) => [list]))
  const normal = new THREE.BufferAttribute(vertexNormals(rest, layer.lists[0]), 3)
  geometry.setAttribute('normal', normal)
  if (layer.slot === 'shoes') axis.value = footAxis(geometry, false)
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.name = layer.slot
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.bind(skeleton, new THREE.Matrix4())
  const p = position.array as Float32Array
  const update = () => {
    vertexNormals(p, layer.lists[0], normal.array as Float32Array<ArrayBuffer>)
    position.needsUpdate = normal.needsUpdate = true
  }
  return {
    mesh, show: stack.show,
    follow(offset: Float32Array, original: Float32Array, now: Float32Array) {
      if (!layer.from) return
      p.set(rest)
      everyShare(layer.from, (v, b, w) => {
        for (let j = b * 3; j < b * 3 + 3; j++) p[v * 3 + j % 3] += w * (now[j] - original[j] + offset[j])
      })
      update()
    },
    reshape(original: Float32Array, now: Float32Array) {
      // Shoes hold their shape in a pose. Only the cut changes their size.
      if (layer.slot !== 'shoes') return
      resizeShoes(rest, original, now, p)
      update()
    },
    dispose() { geometry.dispose() },
  }
}

/** A degree: what a joint turns before the cloth is fitted again. In between it goes with the bones, less than a millimetre off. */
const SAME = Math.PI / 180, BREATH = 0.2
const alike = (a: Pose, b: Pose) => turned(a, b, BENDING) < SAME

/** Meters that cloth moves for each radian of the joint that turns most, in poses it never learnt and while it goes over to what it learnt: 0.22 at most while somebody crouches. */
const SWING = 0.5

/** The cloth itself, with nobody in it: it outlives its meshes, so that the same person can be dressed anew without compiling a shader. */
export interface Wardrobe {
  live: Living
  materials: THREE.MeshPhysicalNodeMaterial[]
  dye(slot: Layer['slot']): ReturnType<typeof layerDye>
  cut(worn: Outfit): void
  dispose(): void
}
function wardrobe(colors: { shirt: number; trousers: number }, worn: Outfit): Wardrobe {
  const live = living(), folds = folded(live), leg = uniform(new THREE.Vector3()), materials = [woven(colors.shirt, folds.height, worn.long), woven(colors.trousers, broken(leg, live), worn.ankle[0] < 0, true)]
  const dyes: Partial<Record<Layer['slot'], ReturnType<typeof layerDye>>> = {}
  materials[0].past = pastTrunk()
  return {
    live, materials,
    dye: (slot) => dyes[slot] ??= layerDye(slot),
    cut({ relief, ankle }) {
      folds.set(relief)
      leg.value.set(...ankle)
    },
    dispose() {
      folds.dispose()
      for (const dye of Object.values(dyes)) dye.material.dispose()
      for (const m of materials) m.dispose()
    },
  }
}

/** What the next clothes of the same person go on from: how they moved, the rest they were cut for, how they lay in the last picture, and from which rest they did. */
export interface Tailored { wardrobe: Wardrobe; moves?: Moves; cut: Float32Array; lay?: Float32Array; rest: Float32Array }

/** milliseconds of work on the clothes between two pictures */
const SLICE = 5

/** How far a joint may turn, radians, before clothes that hang as they did in another pose have to be fitted: until then the bones carry them, some millimetres off. */
const HANGS = 0.2
/** Clothes that learn while somebody looks lie on as they lay. They go over to what they learnt with the pose, from the first of these turns of a joint to the second, radians, so that nothing stirs on who stands still. */
const LEAVES = 0.06, LEFT = 0.35

/** Seconds in which clothes that were only carried along lie down as they really fall. */
const SETTLES = 0.35

export interface Clothed extends SkinMesh {
  /** how far each point of the cloth is from where it lies at rest, shirt first, before the bones carry it */
  moved: Float32Array
  /** Gets ready now for poses that the clothes do not know, which stops the picture for a moment the first time. */
  prepare(): void
  /** how they hang in one pose, for as long as they have not learnt and the pose stays near that one: no fit has to be got ready for it */
  hang(hung: { pose: Pose; clothes: Float32Array }): void
  /** from here on the clothes move as they learnt, and are fitted only in poses far from all they know */
  learn(moves: Moves): void
  /** Whether this pose takes them on their way from how they lay to what they learnt. They have to be worked out in it even if nobody looks, or they would start from there when somebody does. */
  passes(pose: Pose): boolean
  /** Where both garments lie at rest on a body that was reshaped, shirt first, and whose triangles draw the trousers there. They hang from there as they did. */
  carry(lay: Float32Array, trousers?: Drawn): void
  /** for `clothe` on the same person; `dispose` then leaves the cloth */
  handOver(): Tailored
}

/** The body with its clothes on, the skin beneath them left out; it is used and disposed like the bare one. */
export function clothe(body: SkinMesh, worn: Outfit, joined: JoinedPerson, measures: Measures, colors = { shirt: SHIRTS[0], trousers: TROUSERS[0] }, before?: Tailored, levels: Onto[] = []): Clothed {
  const wear = before?.wardrobe ?? wardrobe(colors, worn), { live, materials } = wear
  wear.cut(worn)
  const maps = garmentLevels(worn, levels), foldNeck = neckFold(worn)
  const split = worn.ankle[0] < 0 ? separate(worn.trousers) : undefined
  const slide = split || worn.long ? { valid: false, moving: false } : undefined
  const pressed = split && underShorts(joined, worn.trousers)
  if (pressed) body.mesh.geometry.setAttribute('position', new THREE.BufferAttribute(pressed, 3))
  const opening = worn.ankle[0] > 0 && worn.layers.some((l) => l.slot === 'shoes') ? legOpening(worn) : undefined
  const { skeleton } = body.mesh, shirt = sheet(worn.shirt, worn, worn.shirt.indices, materials[0], skeleton, maps.shirt), trousers = sheet(worn.trousers, worn, worn.worn, materials[1], skeleton, maps.trousers)
  // the body may be reshaped in place later on, and the clothes were cut for this one
  const cutFor = { joined: { ...joined, positions: joined.positions.slice(), normals: joined.normals.slice() }, measures: { ...measures, rest: measures.rest?.map((p) => [...p]) } as Measures }
  let fit: ReturnType<typeof fitter> | undefined
  const first = worn.shirt.positions.length, lay = new Float32Array(first + worn.trousers.positions.length), shift = new Float32Array(lay.length), out = new Float32Array(lay.length), moved = new Float32Array(lay.length)
  lay.set(worn.shirt.positions)
  lay.set(worn.trousers.positions, first)
  /** how much of the shift is still there, and since when it goes away */
  let share = 0, since: number | undefined, known: Moves | undefined, kept = false, laid: Float32Array | undefined, borrowed = false, hung: { pose: Pose; clothes: Float32Array } | undefined
  /** the pose they lay in when they learnt, while what is on the screen still comes from it */
  let stood: Pose | undefined
  const layers = worn.layers.map((layer) => layerMesh(layer, skeleton, wear)), follows = worn.layers.some((layer) => layer.from)
  body.object.add(shirt.mesh, trousers.mesh, ...layers.map((l) => l.mesh))
  body.hide(worn.hidden)
  let base: Float32Array = lay, last: { pose: Pose; weights: Record<string, number> } | undefined, learnt: ReturnType<typeof moving> | undefined
  let tailor: ReturnType<typeof tailoring> | undefined, later: ReturnType<typeof setTimeout> | undefined
  const prepare = () => {
    clearTimeout(later)
    return (fit ??= fitter(worn, cutFor.joined, cutFor.measures, atOnce((tailor ??= tailoring(worn, cutFor.joined, slide)))))
  }
  /** Gets the same ready between the pictures, long before somebody turns or squats. */
  const soon = () => {
    if (fit) return
    tailor ??= tailoring(worn, cutFor.joined, slide)
    for (const end = performance.now() + SLICE; performance.now() < end; ) {
      const { done, value } = tailor.next()
      if (done) return void (fit = fitter(worn, cutFor.joined, cutFor.measures, value))
    }
    later = setTimeout(soon)
  }
  const forget = () => {
    if (slide) slide.valid = slide.moving = false
  }
  const learn = (moves: Moves) => {
    known = moves
    learnt = moving(moves)
  }
  // the same cloth on another body moves as it did until it has learnt better
  if (before && before.cut.length !== lay.length) before = undefined
  if (before?.moves) {
    borrowed = true
    learn({ ...before.moves, mean: before.moves.mean.map((v, i) => v + lay[i] - before.cut[i]) })
  }
  // as far from their rest as the last ones were from theirs: left where those lay, they would bare the skin that they hide, which is not drawn
  let start = before?.lay?.map((v, i) => v + lay[i] - before.rest[i]), now: Level = 0, bare = false
  /** `skin` works out the skin beneath */
  const laidOn = (skin: (slack: number) => boolean, pose: Pose, weights: Record<string, number>, slack: number, intermediate = false): boolean => {
    const settling = since !== undefined
    /** how far this pose moves the cloth, endless where only a fit knows */
    const off = slack && last && learnt ? learnt.apart(pose) : Infinity
    // The fold follows three joints, each turning by at most the largest
    // angle. A 15 cm reach includes the combined motion down to the collar.
    const neck = last && worn.long ? turned(last.pose, pose, neckBones) : 0
    const waits = !slide?.moving && neck * 0.15 < slack && slack > 0 && !bare && !!last && !settling && !start && (stood || off === Infinity ? turned(last.pose, pose, BENDING) * SWING : off) < slack
    // cloth that is fitted to the skin needs the skin of this very pose, and what it learnt does not, also while it is on its way there
    const folded = !intermediate && skin(off === Infinity && !waits ? 0 : slack)
    if (folded && follows) {
      const offset = body.whole()
      for (const layer of layers) layer.follow(offset, cutFor.joined.positions, joined.positions)
    }
    if (since !== undefined) {
      const t = Math.min(1, (performance.now() - since) / 1000 / SETTLES)
      share = 1 - t * t * (3 - 2 * t)
      if (t === 1) since = undefined
    }
    if (waits || (!slide?.moving && last && !bare && !settling && neck < SAME && alike(last.pose, pose) && Object.keys(weights).every((k) => Math.abs(weights[k] - (last!.weights[k] ?? 0)) < BREATH))) {
      if (!intermediate && pending) {
        draw(pending.cloth, pending.pose)
        return true
      }
      return folded
    }
    last = { pose: copied(pose), weights: { ...weights } }
    bare = false
    const hanging = !learnt && hung && turned(hung.pose, pose, BENDING) < HANGS ? hung.clothes : undefined
    const strange = hanging ? 0 : learnt?.(pose, out) ?? 1
    let cloth: Float32Array = out
    if (!strange || (borrowed && strange < 1)) {
      // The next fit must not start from a panel left behind before a
      // turn, even if the legs happen to point the same way again.
      forget()
      if (hanging) out.set(hanging)
    } else {
      // Only an actual fit needs the skin of an intermediate tick.
      if (intermediate) skin(0)
      cloth = prepare()(pose, body.whole())
      if (strange < 1) for (let i = 0; i < out.length; i++) cloth[i] += (1 - strange) * (out[i] - cloth[i])
    }
    if (start) {
      for (let i = 0; i < cloth.length; i++) shift[i] = start[i] - cloth[i]
      start = undefined
      share = 1
      // A transferred bend belongs to the first pose on this body. It
      // cannot outlive the bend while the worker is learning new moves.
      if (borrowed && slide) stood = last.pose
      since = borrowed || stood ? undefined : performance.now()
    }
    if (stood) {
      share = Math.min(share, 1 - THREE.MathUtils.smoothstep(turned(stood, pose, BENDING), LEAVES, LEFT))
      if (!share) stood = undefined
    }
    if (share) for (let i = 0; i < cloth.length; i++) cloth[i] += share * shift[i]
    // Transfers and learning start from the fit. The finishing passes below
    // belong to this picture only, even if the next pose is identical.
    laid ??= new Float32Array(cloth.length)
    laid.set(cloth)
    if (intermediate) pending = { cloth, pose }
    else draw(cloth, pose)
    return true
  }
  // Only the last fit needs normals, prints and render buffers. If the
  // final tick reuses a fit, draw the most recent intermediate one.
  let pending: { cloth: Float32Array; pose: Pose } | undefined
  const draw = (cloth: Float32Array, pose: Pose) => {
    pending = undefined
    foldNeck(cloth, pose)
    const world = forward(measures.rest as Vec3[], pose), matrices = skinMatrices(measures.rest as Vec3[], world)
    opening?.(cloth.subarray(first), world.position as Vec3[])
    split?.(cloth.subarray(first), world.position as Vec3[], matrices)
    for (let i = 0; i < cloth.length; i++) moved[i] = cloth[i] - base[i]
    live.set(creased(world.position as Vec3[]))
    shirt.move(cloth.subarray(0, first), matrices, world)
    trousers.move(cloth.subarray(first), matrices, world)
  }
  // A visible pause still has a previous picture. Even beyond the
  // retained ticks, take a bounded step from that fit. A hidden figure
  // misses whole pictures, so it must start in its new pose instead.
  let tick: number | undefined
  const advance = (pose: Pose & Partial<SampledPose>, slack: number) => {
    if (!slide) return true
    const previous = tick
    tick = pose.tick
    if (tick === undefined || previous === undefined) {
      // Untimed pictures can reuse an already settled fit within the
      // display tolerance. Never reuse a timed panel across that boundary.
      forget()
      if (tick !== previous) last = undefined
    } else if (tick === previous) {
      return !last || bare || !!start || since !== undefined
    } else if (previous !== (pose.fromTick ?? tick - 1 - (pose.earlier?.length ?? 0))) {
      forget()
      last = undefined
    } else if (pose.earlier) {
      for (const { pose: step, breath } of pose.earlier) {
        const weights = { belly: breath, ribs: breath }
        laidOn(s => body.refine(step, weights, s), step, weights, slack, true)
      }
    }
    return true
  }
  return {
    ...body, moved,
    reshape(next, shape, scale) {
      body.reshape(next, shape, scale)
      if (pressed) underShorts(joined, worn.trousers, pressed)
      for (const layer of layers) layer.reshape(cutFor.joined.positions, joined.positions)
    },
    show(level) {
      for (const one of [body, shirt, trousers, ...layers]) one.show(level)
      // a nearer version draws points that have had no normal for a while
      if (level < now) bare = true
      now = level
    },
    pose(pose, travelled, weights = {}, slack = 0) {
      if (!advance(pose, slack)) return body.pose(pose, travelled, weights, slack)
      return laidOn(s => body.pose(pose, travelled, weights, s), pose, weights, slack)
    },
    refine(pose, weights = {}, slack = 0) {
      if (!advance(pose, slack)) return body.refine(pose, weights, slack)
      return laidOn(s => body.refine(pose, weights, s), pose, weights, slack)
    },
    prepare: () => void prepare(),
    hang: (as) => void (hung = as),
    learn(moves) {
      // on a body that was reshaped the shift is what makes them fit, and it stays
      const reshaped = base !== lay
      if (laid && !reshaped) start = laid.slice()
      stood = borrowed || reshaped ? undefined : last?.pose
      borrowed = false
      hung = undefined
      learn(moves)
      last = undefined
      clearTimeout(later)
      later = setTimeout(soon)
    },
    passes: (pose) => !!start || since !== undefined || (!!stood && turned(stood, pose, BENDING) >= LEFT),
    carry(to, as) {
      trousers.drawAs(as)
      for (let i = 0; i < to.length; i++) shift[i] = to[i] - lay[i]
      base = to
      share = 1
      since = last = stood = undefined
    },
    handOver() {
      kept = true
      return { wardrobe: wear, moves: known, cut: lay, lay: laid?.slice(), rest: base }
    },
    dispose() {
      clearTimeout(later)
      body.dispose()
      for (const s of [shirt, trousers]) s.mesh.geometry.dispose()
      for (const layer of layers) layer.dispose()
      if (!kept) wear.dispose()
    },
  }
}
