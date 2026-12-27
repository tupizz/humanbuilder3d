// Hair in TSL: camera facing ribbons that never get thinner than a pixel, coverage instead of blending,
// two shifted highlights along the fibre, light through thin parts and the shade baked into the mass.
import * as THREE from 'three/webgpu'
import {
  abs, asin, attribute, cameraPosition, cameraProjectionMatrix, cos, cross, diffuseColor, dot, exp, float, mix, modelViewMatrix, modelWorldMatrixInverse,
  mx_noise_float, normalLocal, normalView, normalize, positionGeometry, positionLocal, positionViewDirection, screenSize, select, sign, smoothstep, sqrt,
  step, texture, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { ATLAS_COLUMNS, coilGrain, lockAtlas, stubbleGrain, type Mips } from '../hair/atlas.ts'
import type { HairData } from '../hair/build.ts'
import type { Layers } from '../hair/cap.ts'
import type { Rgb } from '../hair/color.ts'
import type { Ribbons } from '../hair/geometry.ts'

function textureOf(mips: Mips, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(mips.levels[0].data, mips.width, mips.height)
  t.mipmaps = mips.levels.map((l) => ({ data: l.data, width: l.width, height: l.height }))
  t.generateMipmaps = false
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

let made: { atlas: THREE.DataTexture; coil: THREE.DataTexture; stubble: THREE.DataTexture } | undefined
const textures = () => (made ??= { atlas: textureOf(lockAtlas(), false), coil: textureOf(coilGrain(), true), stubble: textureOf(stubbleGrain(), true) })

/** Height of the picture in pixels, which sets how thin a ribbon may be drawn. 0 takes the screen's. */
export const pictureHeight = uniform(0)

interface Fibre {
  /** view space direction of the hair */
  tangent: THREE.Node<'vec3'>
  /** share of the sky that reaches in */
  open: THREE.Node<'float'>
}

const lobe = (x: THREE.Node<'float'>, width: number) => exp(x.mul(x).div(-2 * width * width)).div(width * Math.sqrt(2 * Math.PI))
const fresnel = (c: THREE.Node<'float'>) => c.oneMinus().clamp(0, 1).pow(5).mul(0.953).add(0.047)

/** Marschner's three paths in the approximate form of Karis (2016), plus light scattered many times in the mass. */
class HairLightingModel extends THREE.LightingModel {
  fibre: Fibre
  constructor(fibre: Fibre) {
    super()
    this.fibre = fibre
  }

  direct(light: unknown) {
    const { lightDirection: L, lightColor, reflectedLight } = light as { lightDirection: THREE.Node<'vec3'>; lightColor: THREE.Node<'vec3'>; reflectedLight: { directDiffuse: THREE.Node<'vec3'>; directSpecular: THREE.Node<'vec3'> } }
    const T = this.fibre.tangent.normalize()
    const V = positionViewDirection
    const N = normalView
    const color = diffuseColor.rgb.max(0.0005)
    const sinL = dot(T, L).clamp(-0.999, 0.999), sinV = dot(T, V).clamp(-0.999, 0.999)
    const cosD = cos(abs(asin(sinV).sub(asin(sinL))).mul(0.5)).max(0.05)
    const across = L.sub(T.mul(sinL)), seen = V.sub(T.mul(sinV))
    const cosPhi = dot(across, seen).mul(dot(across, across).mul(dot(seen, seen)).add(1e-4).inverseSqrt()).clamp(-1, 1)
    const half = sqrt(cosPhi.mul(0.5).add(0.5).clamp(0, 1))
    const x = sinL.add(sinV)

    // Off the surface of the cuticle: the colour of the light, shifted towards the tip.
    const r = lobe(x.add(0.09), 0.13).mul(half).mul(0.25).mul(fresnel(sqrt(dot(V, L).mul(0.5).add(0.5).clamp(0, 1))))
    // Twice through: forward, in the colour of the hair, seen when lit from behind.
    const h = half.mul(cosPhi.mul(-0.52).add(1.39))
    const through = color.pow(sqrt(h.mul(h).mul(0.416).oneMinus().clamp(0, 1)).mul(0.5).div(cosD))
    const f = fresnel(cosD.mul(sqrt(h.mul(h).oneMinus().clamp(0, 1))))
    const tt = lobe(x.sub(0.05), 0.09).mul(exp(cosPhi.mul(-3.65).sub(3.98))).mul(f.oneMinus().pow(2))
    // Reflected inside once: the second highlight, coloured, shifted towards the root.
    const f2 = fresnel(cosD.mul(0.5))
    const back = color.pow(float(0.8).div(cosD))
    const trt = lobe(x.sub(0.17), 0.21).mul(exp(cosPhi.mul(17).sub(16.78)).add(0.09)).mul(f2.oneMinus().pow(2).mul(f2))

    const nl = dot(N, L)
    const facing = smoothstep(-0.45, 0.35, nl)
    const open = this.fibre.open
    const shaded = open.mul(0.85).add(0.15)
    const cosL = sqrt(sinL.mul(sinL).oneMinus().clamp(0, 1))
    const specular = vec3(r.mul(1.1)).add(back.mul(trt).mul(5.5)).mul(facing).mul(shaded)
      .add(through.mul(tt).mul(open.pow(3)).mul(1.6))
    reflectedLight.directSpecular.addAssign(lightColor.mul(specular).mul(cosL))
    // Many bounces between fibres: soft, around the mass, richer in colour the deeper it goes.
    const luma = dot(color, vec3(0.2126, 0.7152, 0.0722)).max(1e-4)
    const deep = color.div(luma).pow(vec3(open.oneMinus().mul(0.6)))
    const soft = nl.add(0.6).div(1.6).clamp(0, 1)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(color).mul(deep).mul(soft).mul(cosL.mul(0.5).add(0.5)).mul(open.mul(0.9).add(0.1)).mul(0.36))
  }

  indirect(builder: THREE.NodeBuilder) {
    const { irradiance, reflectedLight } = (builder as unknown as { context: { irradiance: THREE.Node<'vec3'>; reflectedLight: { indirectDiffuse: THREE.Node<'vec3'>; indirectSpecular: THREE.Node<'vec3'> } } }).context
    const open = this.fibre.open.mul(0.8).add(0.2)
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).mul(open).mul(0.34))
    // The room reflected in the outline.
    const rim = dot(normalView, positionViewDirection).clamp(0, 1).oneMinus().pow(3)
    reflectedLight.indirectSpecular.addAssign(irradiance.mul(rim.mul(0.012).add(0.003)).mul(open))
  }
}

class HairMaterial extends THREE.MeshStandardNodeMaterial {
  fibre!: Fibre
  setupLightingModel() {
    // The base class declares its own model; ours takes its place.
    return new HairLightingModel(this.fibre) as unknown as THREE.PhysicalLightingModel
  }
}

const colorNode = (rgb: Rgb) => uniform(new THREE.Color().setRGB(...rgb))

function ribbonMaterial(rgb: Rgb, white: Rgb, lighten: number) {
  const material = new HairMaterial()
  material.side = THREE.DoubleSide
  material.alphaToCoverage = true
  const hair = attribute<'vec4'>('hair', 'vec4'), mass = attribute<'vec4'>('mass', 'vec4')
  // The attribute `normal` carries the direction of the fibre, so skinning turns it with the head.
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
  const view = eye.sub(positionLocal)
  const side = normalize(cross(normalize(normalLocal), view))
  const tall = select(pictureHeight.greaterThan(0), pictureHeight, screenSize.y)
  const pixel = view.length().mul(2).div((cameraProjectionMatrix as unknown as { element(i: number): { element(j: number): THREE.Node<'float'> } }).element(1).element(1).mul(tall))
  const real = abs(hair.x)
  const drawn = real.max(pixel.mul(0.62))
  material.positionNode = positionLocal.add(side.mul(sign(hair.x)).mul(drawn))
  const thin = varying(real.div(drawn))
  const tangent = varying(modelViewMatrix.mul(vec4(normalLocal, 0)).xyz)
  material.fibre = { tangent, open: hair.w }
  material.normalNode = transformNormalToView(mass.xyz).normalize()

  const u = varying(hair.y.add(sign(hair.x).mul(0.49)).add(0.5).div(ATLAS_COLUMNS))
  const along = varying(hair.z)
  const lock = texture(textures().atlas, vec2(u, along))
  const shade = varying(mass.w)
  const isWhite = step(1.5, shade)
  const own = shade.sub(isWhite.mul(2))
  const base = mix(colorNode(rgb), colorNode(white), isWhite)
  // Each hair a little different, and lighter where the sun has had it longest.
  const absorb = own.sub(0.5).mul(0.55).add(1).add(lock.b.sub(0.5).mul(0.35)).sub(along.mul(along).mul(lighten))
  material.colorNode = vec4(base.pow(vec3(absorb)).mul(lock.g.mul(0.5).add(0.62)).mul(smoothstep(0, 0.12, along).mul(0.25).add(0.75)), 1)
  material.opacityNode = lock.r.mul(1.25).min(1).mul(thin.pow(0.75))
  material.roughness = 0.5
  return material
}

function layerMaterial(rgb: Rgb, grain: HairData['grain'], length: number) {
  const material = new HairMaterial()
  material.alphaToCoverage = true
  const hair = attribute<'vec4'>('hair', 'vec4'), flow = attribute<'vec3'>('flow', 'vec3')
  const density = hair.x, layer = hair.y
  const p = positionGeometry
  const n = normalize(normalLocal)
  const color = colorNode(rgb)
  if (grain === 'cap') {
    // Streaks along the comb, under the ribbons.
    const flowDir = varying(flow).normalize()
    const acrossDir = normalize(cross(normalize(varying(normalLocal)), flowDir))
    const streaks = mx_noise_float(vec3(dot(p, acrossDir).mul(1100), dot(p, flowDir).mul(70), 0))
    const fine = mx_noise_float(p.mul(900))
    material.fibre = { tangent: varying(modelViewMatrix.mul(vec4(flow, 0)).xyz), open: float(0.4).add(streaks.mul(0.25)) }
    material.colorNode = vec4(color.mul(streaks.mul(0.35).add(0.85)), 1)
    material.opacityNode = smoothstep(0.28, 0.9, density.add(streaks.mul(0.28)).add(fine.mul(0.16)))
    return material
  }
  const tile = grain === 'coil' ? textures().coil : textures().stubble
  const scale = grain === 'coil' ? 1 / 0.03 : 1 / 0.016
  // Three flat projections of the rest pose, blended by the way the surface faces.
  const weight = abs(n).pow(vec3(4))
  const sum = weight.x.add(weight.y).add(weight.z)
  const at = (uv: THREE.Node<'vec2'>) => texture(tile, uv.mul(scale))
  const sample = at(p.zy).mul(weight.x).add(at(p.xz).mul(weight.y)).add(at(p.xy).mul(weight.z)).div(sum)
  const k = layer.mul(3)
  const cover = mix(mix(sample.x, sample.y, k.clamp(0, 1)), mix(sample.z, sample.w, k.sub(2).clamp(0, 1)), smoothstep(1, 2, k))
  const clump = mx_noise_float(p.mul(230)).mul(0.5).add(mx_noise_float(p.mul(90)).mul(0.5))
  material.fibre = { tangent: varying(modelViewMatrix.mul(vec4(flow, 0)).xyz), open: mix(float(0.18), float(1), layer).add(clump.mul(0.25)).clamp(0, 1) }
  material.colorNode = vec4(color.mul(mix(float(0.75), float(1.15), layer)), 1)
  if (grain === 'coil') {
    // Close to the skin it is nearly closed; higher up only the tops of the clumps remain.
    const solid = float(1).sub(layer).pow(2)
    const keep = cover.mul(1.3).add(solid.mul(0.75)).add(clump.mul(layer).mul(0.9)).sub(layer.mul(0.2))
    material.opacityNode = keep.mul(smoothstep(0.05, 0.75, density.add(clump.mul(0.3))))
  } else {
    // Stubble: the skin shows between the hairs, more the shorter they are.
    const full = smoothstep(0, 4, float(length))
    material.opacityNode = cover.mul(float(0.55).add(full.mul(0.5))).add(full.mul(0.2)).mul(smoothstep(0.02, 0.7, density.add(clump.mul(0.3))))
  }
  return material
}

export interface HairObject {
  object: THREE.Group
  triangles: number
  bytes: number
  /** rides the body's skeleton; without this it is a rigid part of whatever holds it */
  dispose(): void
}

function ribbonGeometry(r: Ribbons) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(r.positions, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(r.tangents, 3))
  g.setAttribute('hair', new THREE.BufferAttribute(r.hair, 4))
  g.setAttribute('mass', new THREE.BufferAttribute(r.mass, 4))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(r.skinIndex, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(r.skinWeight, 4))
  g.setIndex(new THREE.BufferAttribute(r.indices, 1))
  return g
}

function layerGeometry(l: Layers) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(l.positions, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(l.normals, 3))
  g.setAttribute('hair', new THREE.BufferAttribute(l.hair, 4))
  g.setAttribute('flow', new THREE.BufferAttribute(l.flow, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(l.skinIndex, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(l.skinWeight, 4))
  g.setIndex(new THREE.BufferAttribute(l.indices, 1))
  return g
}

/** The meshes of one person's hair. `skeleton` makes them follow the body; otherwise they are rigid. */
export function hairObject(data: HairData, skeleton?: { skeleton: THREE.Skeleton; bindMatrix: THREE.Matrix4 }): HairObject {
  const object = new THREE.Group()
  let triangles = 0, bytes = 0
  const disposals: (() => void)[] = []
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string) => {
    const mesh = skeleton ? new THREE.SkinnedMesh(geometry, material) : new THREE.Mesh(geometry, material)
    if (skeleton) (mesh as THREE.SkinnedMesh).bind(skeleton.skeleton, skeleton.bindMatrix)
    mesh.name = name
    mesh.frustumCulled = false
    object.add(mesh)
    triangles += geometry.index!.count / 3
    for (const a of Object.values(geometry.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength
    bytes += geometry.index!.array.byteLength
    disposals.push(() => (geometry.dispose(), material.dispose()))
  }
  const white = data.colors.white
  if (data.layers) add(layerGeometry(data.layers), layerMaterial(data.colors.head, data.grain, data.spec.top), 'hair-cap')
  for (const name of ['head', 'brows', 'lashes', 'beard'] as const) {
    if (!data.parts[name].indices.length) continue
    add(ribbonGeometry(data.parts[name]), ribbonMaterial(data.colors[name], white, name === 'head' ? 0.3 : 0.1), `hair-${name}`)
  }
  return { object, triangles, bytes, dispose: () => disposals.forEach((d) => d()) }
}
