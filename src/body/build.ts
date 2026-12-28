import { targets, type Measures } from '../person/targets.ts'
import { NECK_RING, neckRing } from '../person/neck.ts'
import { regionId, vertexNormals, type SkinnedPart } from '../person/part.ts'
import type { Person } from '../person/person.ts'
import { headStandin } from './headStandin.ts'
import { clamp, mix } from '../person/person.ts'
import { female, male, type Measure } from '../person/anthropometry.ts'
import { buildCage, denseWeights, type Cage } from './cage.ts'
import { formCage } from './form.ts'
import { section } from './tape.ts'
import { chestBreadth, neutralFit, type Fit } from './surface.ts'
import { lerp, sub, type Vec3 } from '../person/vec.ts'
import { BONES } from './skeleton.ts'
import { subdivision, type Subdivision } from './subdivide.ts'
import { orient, signedVolume } from './topology.ts'

interface Topology {
  sub: Subdivision
  faces: number[][]
  indices: Uint32Array
  region: Uint8Array
  seam: Uint32Array
  /** 1 for each triangle that is part of the shorts or the top */
  cloth: Uint8Array
  /** quad edges, for the edge view */
  edges: Uint32Array
}

let cached: Topology | undefined

/** The connectivity never depends on the person, so it is analysed once. */
function topology(cage: Cage, positions: (sub: Subdivision) => Float32Array): Topology {
  if (cached) return cached
  const flip = orient(cage.faces)
  const faces = cage.faces.map((f, i) => (flip[i] ? [...f].reverse() : f))
  let turned = faces
  let sub = subdivision(faces, cage.vertices.length)
  const triangulate = () => {
    const out = new Uint32Array(sub.faces.length * 6)
    sub.faces.forEach((q, i) => out.set([q[0], q[1], q[2], q[0], q[2], q[3]], i * 6))
    return out
  }
  let indices = triangulate()
  if (signedVolume(positions(sub), indices) < 0) {
    turned = faces.map((f) => [...f].reverse())
    sub = subdivision(turned, cage.vertices.length)
    indices = triangulate()
  }

  const rank = [0, 2, 2, 3, 1, 0, 0, 0] // nail over palm and sole over the rest
  const region = new Uint8Array(sub.vertexCount)
  let quad = 0
  cage.faces.forEach((face, f) => {
    for (let k = 0; k < face.length; k++, quad++) {
      for (const v of sub.faces[quad]) if (rank[cage.faceRegion[f]] > rank[region[v]]) region[v] = cage.faceRegion[f]
    }
  })

  const cloth: number[] = []
  cage.faces.forEach((face) => {
    const worn = face.every((v) => cage.vertices[v].garment) ? 1 : 0
    for (let k = 0; k < face.length; k++) cloth.push(worn, worn)
  })

  const seam = new Uint32Array(NECK_RING)
  for (let i = 0; i < NECK_RING / 2; i++) {
    const a = cage.neck[i], b = cage.neck[(i + 1) % cage.neck.length]
    seam[i * 2] = a
    seam[i * 2 + 1] = sub.edge(a, b)
  }

  const lines = new Set<number>()
  const edges: number[] = []
  for (const q of sub.faces) {
    for (let k = 0; k < 4; k++) {
      const a = q[k], b = q[(k + 1) % 4]
      const key = Math.min(a, b) * 1e6 + Math.max(a, b)
      if (!lines.has(key)) lines.add(key), edges.push(a, b)
    }
  }
  cached = { sub, faces: turned, indices, region, seam, cloth: Uint8Array.from(cloth), edges: new Uint32Array(edges) }
  return cached
}

export interface Body extends SkinnedPart {
  measures: Measures
  seam: Uint32Array
  edges: Uint32Array
  cloth: Uint8Array
  /** how far fat had to thicken, in metres, to hold the volume the weight asks for */
  thickness: number
  /** the cage under the skin: its faces, and what one subdivision makes of values on its vertices, which keep their numbers */
  cage: { count: number; faces: number[][]; refine(values: Float32Array, stride: number): Float32Array }
}

function cageArray(cage: Cage, stride: number, value: (v: Cage['vertices'][number]) => ArrayLike<number>): Float32Array {
  const out = new Float32Array(cage.vertices.length * stride)
  cage.vertices.forEach((v, i) => out.set(value(v), i * stride))
  return out
}

/** how near to the middle the inside of a thigh may come */
const TOUCH = 0.0012
const ROUNDS = 4

/**
 * Draws the person, closes the volume with fat, measures the result the way the survey does and turns the
 * outlines until breadths, depths and girths meet. The volume is closed last, and only by thickening fat.
 */
function fitted(person: Person, m: Measures) {
  const fit = neutralFit()
  const ring = neckRing(m)
  const head = headStandin(m)
  const headVolume = signedVolume(head.positions, head.indices)
  let thickness = 0, beyond = 0
  for (let round = 0; ; round++) {
    const drawn = buildCage(person, m, fit)
    const { cage } = drawn
    const topo = topology(cage, (sub) => sub.apply(cageArray(cage, 3, (v) => v.p), 3))
    const flat = formCage(drawn, person, m, (q) => topo.sub.apply(q, 3))
    const positions = topo.sub.apply(flat, 3)
    const soft = topo.sub.apply(cageArray(cage, 1, (v) => [v.soft ?? 0]), 1)
    const lean = positions.slice()
    const normals = vertexNormals(positions, topo.indices)
    const thicken = (t: number) => {
      for (let i = 0; i < soft.length; i++) for (let c = 0; c < 3; c++) positions[i * 3 + c] = lean[i * 3 + c] + normals[i * 3 + c] * soft[i] * t
      // thighs meet at the middle, they do not pass through it
      for (let i = 0; i < soft.length; i++) if (Math.abs(lean[i * 3]) > TOUCH) positions[i * 3] = Math.sign(lean[i * 3]) * Math.max(TOUCH, positions[i * 3] * Math.sign(lean[i * 3]))
      topo.seam.forEach((v, i) => positions.set(ring.positions.subarray(i * 3, i * 3 + 3), v * 3))
      return signedVolume(positions, topo.indices) + headVolume
    }
    const other = thickness + 0.004
    const v0 = thicken(thickness), v1 = thicken(other)
    const asked = thickness + ((m.volume - v0) * 0.004) / (v1 - v0)
    thickness = clamp(asked, -0.012, 0.025)
    beyond += (asked - thickness) / 0.02
    thicken(thickness)
    if (round === ROUNDS) return { cage, topo, positions, thickness, ring }
    turn(fit, person, m, positions, topo.indices, 0.3 * clamp(thickness / 0.012, -1, 1) + beyond)
  }
}

/**
 * `spare` moves every target by that many residual deviations of the survey: a person heavier than their sizes
 * say is a little larger everywhere, not the usual size with fat laid on top.
 */
function turn(fit: Fit, person: Person, m: Measures, positions: Float32Array, indices: Uint32Array, spare: number): void {
  const h = m.heights, j = m.joints
  const more = (key: keyof typeof male) => spare * mix((female[key] as Measure).res, (male[key] as Measure).res, person.sex)
  const level = (y: number, x = 0) => section(positions, indices, [x, y, 0], [0, 1, 0])
  const across = (from: Vec3, to: Vec3, share: number) => section(positions, indices, lerp(from, to, share), sub(to, from))
  const toward = (list: number[], i: number, ratio: number) => (list[i] *= clamp(ratio, 0.85, 1.18))
  const trunk = [
    [0, h.buttock, m.breadth.hip + more('hipbreadth'), m.depth.buttock + more('buttockdepth'), m.girth.buttock + more('buttockcircumference')],
    [1, h.waist, m.breadth.waist + more('waistbreadth'), m.depth.waist + more('waistdepth'), m.girth.waist + more('waistcircumference')],
    [2, h.chest, chestBreadth(person, m) + more('chestbreadth'), m.depth.chest + more('chestdepth'), m.girth.chest + more('chestcircumference')],
  ]
  for (const [at, y, breadth, depth, girth] of trunk) {
    const out = level(y)
    toward(fit.wide, at, (breadth / out.width) ** 1.5)
    fit.square[at] = clamp(fit.square[at] * (girth / out.girth) ** 4, 0.9, 1.45)
    // the seat grows backwards only, the belly forwards, the chest both ways
    const ratio = depth / out.depth
    if (at !== 1) toward(fit.back, at, 1 + (ratio - 1) * (at === 0 ? 1.8 : 0.9))
    if (at !== 0) toward(fit.front, at, 1 + (ratio - 1) * (at === 1 ? 1.8 : 0.9))
  }
  // the top of the back goes on from the chest
  fit.wide[3] = fit.wide[2]
  fit.back[3] = fit.back[2]
  fit.front[3] = Math.sqrt(fit.front[2])
  const limb = (list: number[], i: number, target: number, got: number) => toward(list, i, target / got)
  toward(fit.leg, 0, ((m.girth.thigh + more('thighcircumference')) / level(h.crotch - 0.025, j.knee[0]).girth) ** 1.5)
  limb(fit.leg, 1, m.girth.lowerThigh + more('lowerthighcircumference'), level(h.knee + 0.065, j.knee[0]).girth)
  limb(fit.leg, 2, m.girth.calf + more('calfcircumference'), Math.max(...[0.66, 0.72, 0.78].map((k) => level(h.knee * k, j.knee[0]).girth)))
  limb(fit.leg, 3, m.girth.ankle, Math.min(...[0.03, 0.045, 0.06].map((k) => level(h.malleolus + k, j.ankle[0]).girth)))
  limb(fit.arm, 0, (m.girth.biceps + more('bicepscircumferenceflexed')) * 0.915, across(j.shoulder, j.elbow, 0.55).girth)
  limb(fit.arm, 1, (m.girth.forearm + more('forearmcircumferenceflexed')) * 0.93, across(j.elbow, j.wrist, 0.25).girth)
  limb(fit.arm, 2, m.girth.wrist, across(j.elbow, j.wrist, 0.94).girth)
}

let weights: { skinIndex: Uint16Array; skinWeight: Float32Array } | undefined

/** Weights are drawn on the cage by row and column, the same for everybody, so they are spread over the skin once. */
function skinning(cage: Cage, topo: Topology) {
  if (weights) return { skinIndex: weights.skinIndex.slice(), skinWeight: weights.skinWeight.slice() }
  const { sub } = topo
  const count = sub.vertexCount
  const dense = sub.apply(denseWeights(cage), BONES.length)
  const skinIndex = new Uint16Array(count * 4)
  const skinWeight = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const top = [0, 0, 0, 0], weight = [0, 0, 0, 0]
    for (let b = 0; b < BONES.length; b++) {
      const w = dense[i * BONES.length + b]
      let slot = 0
      while (slot < 4 && weight[slot] >= w) slot++
      if (slot === 4) continue
      for (let k = 3; k > slot; k--) (weight[k] = weight[k - 1]), (top[k] = top[k - 1])
      weight[slot] = w
      top[slot] = b
    }
    const total = weight[0] + weight[1] + weight[2] + weight[3] || 1
    for (let k = 0; k < 4; k++) {
      skinIndex[i * 4 + k] = top[k]
      skinWeight[i * 4 + k] = weight[k] / total
    }
  }
  weights = { skinIndex: skinIndex.slice(), skinWeight: skinWeight.slice() }
  return { skinIndex, skinWeight }
}

export function buildBody(person: Person): Body {
  const measures = targets(person)
  const { cage, topo, positions, thickness, ring } = fitted(person, measures)
  const { sub } = topo
  const count = sub.vertexCount

  const region = topo.region.slice()
  const worn = new Float32Array(count)
  topo.indices.forEach((v, i) => topo.cloth[(i / 3) | 0] && (worn[v] = 1))
  const skin = regionId('skin'), garment = regionId('garment')
  for (let i = 0; i < count; i++) if (region[i] === skin && worn[i]) region[i] = garment

  const { skinIndex, skinWeight } = skinning(cage, topo)
  topo.seam.forEach((v, i) => {
    skinIndex.set([BONES.indexOf('neck_01'), BONES.indexOf('neck_02'), 0, 0], v * 4)
    skinWeight.set([ring.weights[i * 2], ring.weights[i * 2 + 1], 0, 0], v * 4)
  })

  const uvs = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    uvs[i * 2] = 0.5 + Math.atan2(positions[i * 3], positions[i * 3 + 2]) / (2 * Math.PI)
    uvs[i * 2 + 1] = positions[i * 3 + 1] / person.height
  }
  return { positions, indices: topo.indices, uvs, skinIndex, skinWeight, region, morphs: {}, seam: topo.seam, measures, edges: topo.edges, cloth: topo.cloth, thickness, cage: { count: cage.vertices.length, faces: topo.faces, refine: topo.sub.apply } }
}
