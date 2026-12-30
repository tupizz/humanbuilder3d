// Hair in TSL: camera facing ribbons that never get thinner than a pixel, coverage instead of blending,
// two shifted highlights along the fibre, light through thin parts, and shade from how deep a point lies in the hair.
// tools/hair-render.ts writes the same formulas for Node; change both together.
import * as THREE from 'three/webgpu'
import type { Move } from './lidded.ts'
import {
  abs, asin, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, cross, diffuseColor, dot, exp, exp2, float, fract, fwidth, log2, max, mix, modelViewMatrix, modelWorldMatrixInverse,
  normalLocal, positionLocal, positionViewDirection, cameraViewMatrix, screenCoordinate, screenSize, select, sign, sin, smoothstep, sqrt, step, tangentLocal, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { bone } from '../body/skeleton.ts'
import { ATLAS_COLUMNS, lockAtlas, type Mips } from '../hair/atlas.ts'
import type { HairData } from '../hair/build.ts'
import { amongDark, floorOf, glossOf, greyOf, grownOut, shadeOf } from '../hair/color.ts'
import { BLENDS, CLOSED, drawnAt, farOf, firmAt, LASH_END, LONE, softEnds } from '../hair/far.ts'
import type { Ribbons } from '../hair/geometry.ts'
import { Column } from '../hair/strand.ts'
import { blocker, towards, turned, windowLight, WINDOWS, type Skull } from './light.ts'
import { offSurface } from './off.ts'
import { isShadow, pixelsPerMeter, tallOf } from './seen.ts'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

let made: THREE.DataTexture | undefined
function atlas(mips?: Mips): THREE.DataTexture {
  if (made) return made
  mips ??= lockAtlas()
  const t = new THREE.DataTexture(mips.levels[0].data, mips.width, mips.height)
  t.mipmaps = mips.levels.map((l) => ({ data: l.data, width: l.width, height: l.height }))
  t.generateMipmaps = false
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 8
  // Braids repeat along their length.
  t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return (made = t)
}

/** Height of the picture in pixels, which sets how thin a ribbon may be drawn. 0 takes the screen's. */
export const pictureHeight = uniform(0)

/** What the light needs to know of a point of hair, in view space. */
interface Fibre {
  tangent: V3
  /** way out of the hair */
  out: V3
  /** hair crossed on the way out: the mean, and how much less towards `out` */
  mean: F
  less: F
  /** hair before the point as the eye sees it: it was seen, so little of what the grid counts there can be real */
  before: F
  /** what `glossOf` and `floorOf` tell */
  gloss: F
  floor: F
  /** share of the light round the inside that its age leaves */
  inner: F
  /** 0..1, how near the front of its lock */
  front: F
  /** each hair throws its light a little differently */
  shift: F
}

/** Share of the hair before a seen point that is taken away. */
const BEHIND = 0.7
/** Where head and neck hide a window its light still comes in around them, from hair to hair and warmed by each. Without it the hair beside the neck is a black plate. */
const AROUND = 1.2
/** The ends are old and rough, and throw back less than the roots by this share. */
const WORN = 0.78
/** What hair has lost of its shine by its age it has lost by this share of the light that goes once round inside. */
const INNER = 0.54
/** How much the shine off the surface takes the colour of the hair: white as the light it would make the bright ends look grey. */
const TINT = 0.25
/** How far locks are rolled about their own axis, as a tangent, so that one comes out of another along a wedge and not at a square cut. Near the root they lie flat, or one edge would sink into the skin. */
const ROLL = 0.7
/** cosine between a lock and the line of sight from which it starts to lie down, and where it lies */
const ALONG = [0.6, 0.9] as const
/** how squarely one has to look at tied hair before its locks roll */
const OUTLINE = [0.05, 0.4] as const
/** share of the roll that is left on the outline, or a lock would come out from under another at a square cut */
const EDGED = 0.2
/** share of a tied lock over which its hairs begin, each at its own place, and over which one fades in */
const BEGINS = 0.08, FADES = 0.03

const lobe = (x: F, width: number) => exp(x.mul(x).div(-2 * width * width)).div(width * Math.sqrt(2 * Math.PI))
const fresnel = (c: F) => clamp(c, 0, 1).oneMinus().pow(5).mul(0.45).add(0.047)

/**
 * The three paths of light through a hair of Marschner et al. 2003 (off the surface, through it, and once round
 * inside), with fitted curves in place of the integrals across the fibre, plus light that has crossed many hairs.
 * The curves across the fibre of the second and third path are fitted ones from Karis, "Physically Based Hair Shading in Unreal" (Epic Games, 2016).
 */
function scatter(f: Fibre, L: V3, light: V3, open: F, soft: number): V3 {
  const T = f.tangent, V = positionViewDirection as V3
  const color = diffuseColor.rgb.max(0.0003)
  const sinL = clamp(dot(T, L), -0.999, 0.999).toVar(), sinV = clamp(dot(T, V), -0.999, 0.999)
  const cosL = sqrt(sinL.mul(sinL).oneMinus())
  const cosD = max(cos(abs(asin(sinV).sub(asin(sinL))).mul(0.5)), 0.05).toVar()
  const across = L.sub(T.mul(sinL)), seen = V.sub(T.mul(sinV))
  const cosPhi = clamp(dot(across, seen).mul(dot(across, across).mul(dot(seen, seen)).add(1e-4).inverseSqrt()), -1, 1).toVar()
  const half = sqrt(clamp(cosPhi.mul(0.5).add(0.5), 0, 1)).toVar()
  const x = sinL.add(sinV).add(f.shift).toVar()
  // Off the cuticle, moved towards the root: the colour of the light, warmed by the hair it crosses on its way out of the lock.
  const tint = mix(vec3(1), color.div(max(color.r, max(color.g, color.b))), TINT)
  const r = lobe(x.add(0.14), 0.13 * soft).mul(half).mul(fresnel(sqrt(clamp(dot(V, L).mul(0.5).add(0.5), 0, 1)))).mul(f.gloss)
  // Straight through: seen when the lamp is behind.
  const h = cosPhi.mul(-0.8).add(0.6).mul(half).add(1).mul(half).mul(0.6)
  const through = color.pow(vec3(sqrt(h.mul(h).mul(0.416).min(0.95).oneMinus()).mul(0.35).div(cosD)))
  const tt = lobe(x.sub(0.07), 0.12).mul(exp(cosPhi.mul(-3.65).sub(3.98))).mul(0.7)
  // Once round inside: the colour of the hair, moved towards the tip.
  const back = color.pow(vec3(float(0.55).div(cosD)))
  const trt = lobe(x.sub(0.2), 0.34 * soft).mul(exp(cosPhi.mul(17).sub(16.78)).mul(0.5).add(0.12)).mul(0.55).mul(f.inner)
  const nl = dot(f.out, L)
  const facing = smoothstep(-0.3, 0.45, nl)
  const wrap = clamp(nl.add(0.35).div(1.35), 0, 1)
  const many = color.pow(vec3(open.mul(-0.15).add(0.85))).add(f.floor).mul(wrap).mul(open).mul(cosL.mul(0.55).add(0.45)).div(Math.PI)
  return light.mul(cosL.mul(tint.mul(r).add(back.mul(trt)).mul(facing).mul(open).add(through.mul(tt).mul(open).mul(open).mul(exp(max(f.mean, 0).negate())))).add(many)) as V3
}

/** The bright windows of the room, as directions and strengths; a hair sees less of a wide window than a plane does. */
const PANES = WINDOWS.map((w) => ({ at: turned(towards(w)), light: new THREE.Color(w.color).multiplyScalar(0.64 * windowLight(w)) }))

class HairLightingModel extends THREE.LightingModel {
  fibre: Fibre
  skull: ReturnType<typeof blocker>
  constructor(fibre: Fibre, skull: ReturnType<typeof blocker>) {
    super()
    this.fibre = fibre
    this.skull = skull
  }

  direct(light: unknown) {
    const { lightDirection, lightColor, reflectedLight } = light as { lightDirection: V3; lightColor: V3; reflectedLight: { directDiffuse: V3 } }
    const f = this.fibre
    const open = exp(max(f.mean.sub(f.less.mul(dot(f.out, lightDirection))).sub(f.before), 0).mul(-0.75)).mul(f.front)
    reflectedLight.directDiffuse.addAssign(scatter(f, lightDirection, lightColor.mul(this.skull.open(lightDirection)) as V3, open, 1))
  }

  indirect(builder: THREE.NodeBuilder) {
    const { irradiance, reflectedLight } = (builder as unknown as { context: { irradiance: V3; reflectedLight: { indirectDiffuse: V3 } } }).context
    const f = this.fibre
    const sky = exp(max(f.mean.sub(f.less.mul(0.85)).sub(f.before), 0).mul(-0.5)).mul(0.82).add(0.18).mul(f.front)
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb.pow(vec3(0.85)).add(f.floor)).mul(sky).div(Math.PI))
    for (const { at, light } of PANES) {
      const L = cameraViewMatrix.mul(vec4(at, 0)).xyz as V3
      const open = this.skull.open(L).toVar(), window = vec3(light.r, light.g, light.b)
      reflectedLight.indirectDiffuse.addAssign(scatter(f, L, window.mul(open) as V3, sky, 1.6))
      reflectedLight.indirectDiffuse.addAssign(window.mul(open.oneMinus()).mul(diffuseColor.rgb.pow(vec3(0.6))).mul(f.front).mul(AROUND / Math.PI))
    }
  }
}

class HairMaterial extends THREE.MeshStandardNodeMaterial {
  fibre!: Fibre
  skull!: ReturnType<typeof blocker>
  setupLightingModel() {
    // The base class declares its own model; ours takes its place.
    return new HairLightingModel(this.fibre, this.skull) as unknown as THREE.PhysicalLightingModel
  }
}

const HEAD = bone('head'), middle = new THREE.Vector3()

/** a value along a triangle, taken where the triangle is and not at the middle of the pixel */
const inside = <T extends THREE.Node>(value: T): T => (varying(value as never) as unknown as { setInterpolation(type: string, sampling: string): T }).setInterpolation(THREE.InterpolationSamplingType.PERSPECTIVE, THREE.InterpolationSamplingMode.CENTROID)

/** What a drawing of hair knows of its person, in numbers that may change while it is shown. `soft` and `least` choose the shader itself. */
interface Dye { rgb: V3; root: V3; reach: F; white: V3; grey: F; gloss: F; floor: F; shade: F; wide: THREE.UniformNode<'float', number>; firm: THREE.UniformNode<'float', number>; tied: F }

function ribbonMaterial({ rgb, root, reach, white, grey, gloss, floor, shade, wide, firm, tied }: Dye, least: number, soft: boolean, skull: ReturnType<typeof blocker>, blended: boolean) {
  const material = new HairMaterial()
  material.skull = skull
  material.side = THREE.DoubleSide
  // What covers little of what is behind it is blended, in any order: picked by samples, stubble would show as a grid from afar and a single hair as a dotted line.
  material.transparent = material.forceSinglePass = blended
  material.depthWrite = !blended
  material.alphaToCoverage = !blended
  // Otherwise opacity only picks samples. Written to the canvas it would let the page behind show through.
  material.blending = THREE.CustomBlending
  material.blendSrc = blended ? THREE.SrcAlphaFactor : THREE.OneFactor
  material.blendDst = blended ? THREE.OneMinusSrcAlphaFactor : THREE.ZeroFactor
  material.blendSrcAlpha = THREE.ZeroFactor
  material.blendDstAlpha = THREE.OneFactor
  const hair = attribute<'vec4'>('hair', 'vec4'), depth = attribute<'vec3'>('depth', 'vec3')
  // `normal` carries the direction of the fibre and `tangent` the way out of the hair, so skinning turns both.
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
  const view = eye.sub(positionLocal)
  const flat = step(Column.stubble - 0.5, hair.y).mul(step(hair.y, Column.sparse + 0.5))
  // Seen along its length a lock lies on the hair below, or it would stand up as a card.
  const lying = smoothstep(...ALONG, abs(dot(normalLocal.normalize(), view.normalize()))).mul(step(hair.y, Column.wisp + 0.5)).max(flat)
  const across = cross(normalLocal.normalize(), mix(view.normalize(), tangentLocal.xyz, lying)).normalize()
  const roll = fract(attribute<'vec4'>('tangent', 'vec4').w.mul(43.7)).sub(0.5).mul(2 * ROLL).mul(step(hair.y, Column.wisp + 0.5)).mul(smoothstep(0.08, 0.35, hair.w))
    // Hair pulled tight has a smooth outline, so there its locks stay flat.
    .mul(mix(1, smoothstep(...OUTLINE, abs(dot(tangentLocal.xyz, view.normalize()))).mul(1 - EDGED).add(EDGED), tied))
  const side = across.add(cross(across, normalLocal.normalize()).mul(roll))
  const tall = select(pictureHeight.greaterThan(0), pictureHeight, screenSize.y)
  const focal = (cameraProjectionMatrix as unknown as { element(i: number): { element(j: number): F } }).element(1).element(1)
  // Only a camera has pixels to fill. Widened for the map of a lamp, which looks without perspective, a lock would count as thin air.
  const lamp = (cameraProjectionMatrix as unknown as { element(i: number): { element(j: number): F } }).element(3).element(3)
  // The cameras of a CubeCamera stand on their heads and have a negative one; without its sign taken away no hair would be widened there.
  const pixel = view.length().mul(2).div(abs(focal).mul(tall)).mul(lamp.oneMinus())
  const rope = step(Column.braid - 0.5, hair.y).mul(step(hair.y, Column.twist + 0.5))
  const ends = soft ? smoothstep(0.35, 0.9, hair.w).mul(step(hair.y, Column.wisp + 0.5)) : float(0)
  const real = abs(hair.x).mul(mix(wide, 1, rope.max(ends))), drawn = real.max(pixel.mul(0.62))
  material.positionNode = positionLocal.add(side.mul(sign(hair.x)).mul(drawn))
  const thin = varying(real.div(drawn).mul(mix(1, wide.reciprocal(), ends)))

  const uv = varying(vec2(hair.y.add(sign(hair.x).mul(0.49)).add(0.5).div(ATLAS_COLUMNS), hair.z))
  // The picture repeats for braids. Past its last row a lock that ends would read its own full root, and leave dashes in the air below the tip.
  const { width, height } = atlas().image as { width: number; height: number }, row = max(fwidth(uv.y), fwidth(uv.x).mul(width / height / atlas().anisotropy)).max(1 / height)
  const repeats = varying(step(Column.sparse + 0.5, hair.y))
  // Nor may a patch of stubs seen from afar read the column beside its own.
  const lies = varying(flat), middle = varying(hair.y.add(0.5).div(ATLAS_COLUMNS)), edge = mix(1, fwidth(uv.x).mul(-ATLAS_COLUMNS).add(0.5).max(0.05), lies).div(ATLAS_COLUMNS)
  const until = (rows: number) => vec2(uv.x.clamp(middle.sub(edge), middle.add(edge)), uv.y.min(row.mul(-rows).add(1).max(0.5).add(repeats.mul(9))))
  // The level is worked out here: left to the card, with a bias, it goes by the way along the lock, where the picture is hardly made smaller, and a gap wider than a pixel stays open as a row of dashes.
  const level = log2(max(fwidth(uv.x).mul(width), 1)).add(CLOSED.coarser).min(CLOSED.most)
  const read = texture(atlas(), until(1)), coarse = texture(atlas(), vec2(until(1).x, uv.y.min(exp2(level).div(height).oneMinus().add(repeats.mul(9))))).level(level)
  const body = varying(step(hair.y, Column.wisp + 0.5))
  // A gap that is closed takes the shade of the hairs around it, not the dark of the hole.
  const lock = soft ? read : mix(read, coarse, read.r.mul(2).min(1).oneMinus().mul(body)).toVar()
  // A lock thinner than a pixel is met beside its middle. Worked out at the middle, outside the triangle, the depth fell far under zero and the light through the hair grew without end: a white dot.
  const T = inside(modelViewMatrix.mul(vec4(normalLocal, 0)).xyz as V3).normalize()
  const N = inside(modelViewMatrix.mul(vec4(tangentLocal, 0)).xyz as V3).normalize()
  const lean = lock.a.sub(128 / 255).mul(Math.PI)
  const over = cross(T, positionViewDirection).normalize()
  const told = inside(depth as V3), mean = told.x.mul(shade), less = told.y.mul(shade), aged = told.z
  material.fibre = {
    tangent: T.mul(cos(lean)).add(over.mul(sin(lean))).normalize().toVar() as V3,
    out: N as V3, mean, less, gloss: smoothstep(0.35, 0.9, hair.w).mul(WORN).max(aged).oneMinus().mul(gloss), inner: aged.mul(INNER).oneMinus() as F, floor, before: max(mean.sub(less.mul(dot(N, positionViewDirection))), 0).mul(BEHIND).toVar() as F,
    front: lock.g.mul(0.78).add(0.22), shift: lock.b.sub(0.5).mul(0.22),
  }
  material.normalNode = N

  const own = varying(attribute<'vec4'>('tangent', 'vec4').w)
  // White hairs are whole hairs; from afar their share is what remains.
  // Of the last few that keep their colour each would lie alone on the white, like a crack.
  const share = mix(clamp(own.mul(0.6).add(0.7).mul(grey), 0, 1), 1, smoothstep(0.85, 0.95, grey))
  const far = clamp(log2(max(fwidth(uv.x).mul(ATLAS_COLUMNS * 128), 1)).div(2.5), 0, 1)
  const single = varying(step(Column.hair - 0.5, hair.y).mul(step(hair.y, Column.hair + 0.5)))
  const among = mix(smoothstep(float(0.9).sub(share), float(1.1).sub(share), lock.b), share, far)
  // The soft edges of both choices reach past nothing: without grey there is no white hair.
  const isWhite = mix(among.mul(share.mul(10).min(1)), mix(smoothstep(float(0.98).sub(share), float(1.02).sub(share), fract(own.mul(7.31))), share, smoothstep(...BLENDS, wide)).mul(share.mul(40).min(1)), single)
  // Each hair absorbs a little more or less, and the tip, which has seen most sun, the least.
  const absorb = clamp(float(1.12).sub(own.mul(0.3)).sub(lock.b.sub(0.5).mul(0.35)).sub(hair.w.mul(0.07)), 0.5, 1.5)
  material.colorNode = vec4(mix(mix(root, rgb, smoothstep(reach.mul(0.3), reach, hair.w)), white, isWhite).pow(vec3(absorb)), 1)
  // Faint coverage would show as an even grey rim; what is left of it gets firmer.
  const closed = soft ? float(0) : smoothstep(CLOSED.open, CLOSED.shut, coarse.r).mul(body)
  const begun = smoothstep(0, FADES, hair.w.sub(lock.b.mul(BEGINS))).oneMinus().mul(body).mul(tied).oneMinus()
  const beside = soft ? float(1) : mix(1, smoothstep(LONE.from, LONE.to, coarse.r).max(smoothstep(...LONE.end, hair.w)), body)
  const firmer = read.r.mul(1.45).sub(0.17).mul(mix(1, firm, body)).mul(beside).max(closed).clamp(0, 1).mul(thin).mul(begun)
  // The stubs of a shaved head run together from afar. Made firmer only their peaks would be left, as dark dots in rows, and paler skin; as they are the tone stays the same.
  const cover = mix(firmer, read.r, lies)
  // Four samples a pixel know five coverages; grain between them keeps single hairs that cover less than one.
  // Every lock has a grain of its own, or the holes of all layers would fall on the same pixels and show as a mesh.
  const grain = fract(fract(dot(screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715))).mul(52.9829189).add(own.mul(97.31)))
  // What covers all of a pixel keeps all its samples: one less, and a pale shirt behind the lock shows through as rows of dots.
  material.opacityNode = blended ? cover : cover.add(grain.sub(0.5).mul(cover.oneMinus().mul(8).min(1)).mul(0.125)).mul(step(0.004, cover)).mul(step(least, thin))
  material.maskShadowNode = cover.greaterThan(0.4)
  // graphics cards carry sixteen values from corner to pixel, and this material is near that: `N` is there already
  material.receivedShadowPositionNode = offSurface(cameraViewMatrix.transpose().mul(vec4(N, 0)).xyz.normalize() as V3)
  return material
}

type Name = 'head' | 'brows' | 'lashes' | 'beard'
/** The materials of one head of hair. They outlive its meshes, so that the same person can grow it anew without compiling a shader. */
export interface HairDye { skull: ReturnType<typeof blocker>; parts: Partial<Record<Name, ReturnType<typeof dyed>>> }

/** `kinds` says of each material whether it is blended. */
function dyed(name: Name, soft: boolean, kinds: boolean[], skull: ReturnType<typeof blocker>) {
  const [rgb, root, white] = [0, 0, 0].map(() => uniform(new THREE.Color())), [reach, grey, gloss, floor, shade, wide, firm, tied] = [1, 0, 1, 0, 1, 1, 1, 0].map((v) => uniform(v))
  const make = (blended: boolean) => ribbonMaterial({ rgb: rgb as unknown as V3, root: root as unknown as V3, white: white as unknown as V3, reach, grey, gloss, floor, shade, wide, firm, tied }, name === 'lashes' ? LASH_END : 0, soft, skull, blended)
  const materials = kinds.map(make)
  let worn: HairData['spec']
  return {
    materials, kinds, soft, wide, firm,
    grey(share: number) {
      grey.value = greyOf(name, worn, share)
      if (name !== 'beard') white.value.setRGB(...amongDark(worn, share))
      shade.value = shadeOf(name, { ...worn, grey: share })
    },
    wear({ colors, spec }: Pick<HairData, 'colors' | 'spec'>) {
      worn = spec
      rgb.value.setRGB(...colors[name])
      root.value.setRGB(...(name === 'head' ? colors.root : colors[name]))
      white.value.setRGB(...(name === 'beard' ? colors.grizzle : colors.white))
      reach.value = grownOut(spec.top)
      grey.value = greyOf(name, spec, spec.grey)
      gloss.value = glossOf(spec, name)
      floor.value = floorOf(name, colors[name])
      shade.value = shadeOf(name, spec)
      tied.value = spec.cut === 'tied' ? 1 : 0
    },
  }
}

export interface HairObject {
  object: THREE.Group
  /** The lashes and what each pose of the lids adds to them. */
  blink(poses: Ribbons[]): { mesh: THREE.Mesh; moves: Move[] } | undefined
  /** the same hair with its points elsewhere, and with another share of white in it */
  reshape(parts: Partial<Record<Name, Float32Array>>, grey: number): void
  triangles: number
  bytes: number
  /** for `hairObject` of the same person; `dispose` then leaves them */
  handOver(): HairDye
  dispose(): void
}

function ribbonGeometry(r: Ribbons) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(r.positions, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(r.tangents, 3))
  g.setAttribute('tangent', new THREE.BufferAttribute(r.mass, 4))
  g.setAttribute('hair', new THREE.BufferAttribute(r.hair, 4))
  g.setAttribute('depth', new THREE.BufferAttribute(r.depth, 3))
  g.setAttribute('skinIndex', new THREE.Uint32BufferAttribute(r.skinIndex, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(r.skinWeight, 4))
  g.setIndex(new THREE.BufferAttribute(r.indices, 1))
  return g
}

/** The meshes of one person's hair. `skeleton` makes them follow the body; without it they are a rigid part of what holds them. */
export function hairObject(data: Omit<HairData, 'strands'>, skeleton?: { skeleton: THREE.Skeleton; bindMatrix: THREE.Matrix4 }, head?: Skull, before?: HairDye): HairObject {
  const { skull, parts: left } = before ?? { skull: blocker(), parts: {} }, parts: HairDye['parts'] = {}
  if (head) skull.wear(head)
  atlas(data.atlas)
  const object = new THREE.Group()
  let triangles = 0, bytes = 0
  const disposals: (() => void)[] = []
  let kept = false
  for (const name of ['head', 'brows', 'lashes', 'beard'] as const) {
    const old = left[name], soft = softEnds(data.spec, name), { ropes, stubble, singles, indices } = data.parts[name], kinds = name === 'brows' ? [true] : stubble > ropes || (name === 'head' && singles < indices.length) ? [false, true] : [false]
    const same = indices.length && old?.soft === soft && `${old.kinds}` === `${kinds}`
    if (!same) old?.materials.forEach((m) => m.dispose())
    if (!indices.length) continue
    const dye = same ? old : dyed(name, soft, kinds, skull), { wide, firm, materials } = dye, far = farOf[name]
    dye.wear(data)
    parts[name] = dye
    const geometry = ribbonGeometry(data.parts[name])
    if (kinds.length > 1) for (const [start, end, which] of [[0, ropes, 0], [ropes, stubble, 1], [stubble, singles, 0], [singles, indices.length, 1]]) if (end > start) geometry.addGroup(start, end - start, which)
    const worn = kinds.length > 1 ? materials : materials[0]
    const mesh: THREE.Mesh = skeleton ? new THREE.SkinnedMesh(geometry, worn) : new THREE.Mesh(geometry, worn)
    if (mesh instanceof THREE.SkinnedMesh) mesh.bind(skeleton!.skeleton, skeleton!.bindMatrix)
    mesh.name = `hair-${name}`
    mesh.frustumCulled = false
    // The hair of the head shades itself by depth, and its shadow falls on skin, brows and beard.
    mesh.castShadow = name === 'head'
    mesh.receiveShadow = name !== 'head'
    geometry.computeBoundingSphere()
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (!(camera instanceof THREE.PerspectiveCamera) || isShadow(scene)) return
      middle.copy(mesh.geometry.boundingSphere!.center)
      // whoever walks leaves the place of the mesh behind, and the hair is where the head is
      if (mesh instanceof THREE.SkinnedMesh) middle.applyMatrix4(mesh.skeleton.boneInverses[HEAD]).applyMatrix4(mesh.skeleton.bones[HEAD].matrixWorld)
      else middle.applyMatrix4(mesh.matrixWorld)
      const tall = pictureHeight.value || tallOf(renderer as unknown as THREE.WebGPURenderer)
      const drawn = far(1 / pixelsPerMeter(middle, mesh.matrixWorld, camera, tall))
      wide.value = drawn.wide
      firm.value = firmAt(data.spec, name, drawn.wide)
      mesh.geometry.setDrawRange(0, drawnAt(data.parts[name], drawn.share))
    }
    object.add(mesh)
    triangles += geometry.index!.count / 3
    for (const a of Object.values(geometry.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength
    bytes += geometry.index!.array.byteLength
    disposals.push(() => (mesh.geometry.dispose(), kept || materials.forEach((m) => m.dispose())))
  }
  const blink = (poses: Ribbons[]) => {
    const mesh = object.getObjectByName('hair-lashes') as THREE.Mesh | undefined, rest = data.parts.lashes
    if (!mesh || poses.some((p) => p.positions.length !== rest.positions.length)) return
    const moves = (all: Float32Array[], from: Float32Array) => {
      const by = all.map((values) => values.map((v, i) => v - from[i]))
      // The first is shut, the second half shut, which comes on top of half the first.
      by[1] = by[1].map((v, i) => v - by[0][i] / 2)
      return by
    }
    const normal = moves(poses.map((p) => p.tangents), rest.tangents)
    return { mesh, moves: moves(poses.map((p) => p.positions), rest.positions).map((position, i) => ({ position, normal: normal[i] })) }
  }
  return {
    object, triangles, bytes, blink,
    reshape(places, grey) {
      for (const mesh of object.children as THREE.Mesh[]) {
        const name = mesh.name.slice('hair-'.length) as Name, position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
        parts[name]!.grey(grey)
        if (places[name]) position.array.set(places[name]), (position.needsUpdate = true)
      }
    },
    handOver: () => ((kept = true), { skull, parts }),
    dispose: () => disposals.forEach((d) => d()),
  }
}
