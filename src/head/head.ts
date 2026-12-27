// Person record -> one closed head down to the neck ring, plus the fixed subdivision that smooths it.
import { add, lerp, mix, scale, smoothstep, sub, type V3 } from './math.ts'
import { createWarp } from './rbf.ts'
import { shapeOf, type Shape } from './shape.ts'
import { createRng } from '../person/rng.ts'
import { measure } from '../person/measure.ts'
import { neckRing, type NeckRing } from '../person/neck.ts'
import type { Person } from '../person/person.ts'
import { regionId, type SkinnedPart } from '../person/part.ts'
import { bone } from '../body/skeleton.ts'
import { foldsOf } from './folds.ts'
import { landmarks } from './landmarks.ts'
import { Region, buildCage, insideEye, type Cage } from './cage.ts'
import { applyRow, compile, subdivide, type Matrix, type Subdivision } from './subdivide.ts'

const LEVELS = 2
const RING = 48

type Topology = {
  mirror: Int32Array // full cage index of each half vertex's mirror image
  halfCount: number
  matrix: Matrix
  indices: Uint32Array
  region: Uint8Array
  count: number // head vertices before the ring
  flow: Uint32Array // vertex pairs: the quad edges one level below the drawn mesh
}

let topology: Topology | undefined

function buildTopology(cage: Cage): Topology {
  const halfCount = cage.points.length
  const mirror = new Int32Array(halfCount)
  let full = halfCount
  cage.points.forEach((p, i) => (mirror[i] = p[0] === 0 ? i : full++))
  const region = new Array<number>(full)
  cage.region.forEach((r, i) => (region[i] = region[mirror[i]] = r))
  const faces = [...cage.faces, ...cage.faces.map((f) => f.map((v) => mirror[v]).reverse())]
  let mesh: Subdivision = { faces, region, stencil: Array.from({ length: full }, (_, i) => new Map([[i, 1]])) }
  let coarse = mesh
  for (let i = 0; i < LEVELS; i++) {
    coarse = mesh
    mesh = subdivide(mesh)
  }
  // Vertices keep their index through a subdivision, so coarse edges join vertices of the fine mesh.
  if (coarse.faces === faces) coarse = mesh
  const flow = new Uint32Array(coarse.faces.flatMap((f) => f.flatMap((v, i) => [v, f[(i + 1) % f.length]])))
  const flat = new Array<boolean>(full)
  cage.plain.forEach((v, i) => (flat[i] = flat[mirror[i]] = v))
  const { triangles, used } = thin(coarse, mesh, flat)
  const index = new Map(used.map((v, i) => [v, i]))
  return {
    mirror, halfCount,
    matrix: compile(used.map((v) => mesh.stencil[v])),
    indices: new Uint32Array(triangles.map((v) => index.get(v)!)),
    region: Uint8Array.from(used, (v) => mesh.region[v]),
    count: used.length,
    flow: flow.map((v) => index.get(v)!),
  }
}

// The low vault is nearly flat and hair covers it: keep it one subdivision level coarser.
// Face k of the coarse mesh became faces 4k..4k+3 of the fine one, one at each of its corners.
function thin(coarse: Subdivision, fine: Subdivision, flat: boolean[]) {
  const share = (v: number) => [...coarse.stencil[v]].reduce((sum, [i, w]) => sum + (flat[i] ? w : 0), 0)
  const plain = coarse.faces.map((f) => f.every((v) => share(v) > 0.5))
  const owner = new Map<string, number[]>()
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`)
  coarse.faces.forEach((f, k) => f.forEach((a, i) => {
    const e = key(a, f[(i + 1) % f.length])
    owner.set(e, [...(owner.get(e) ?? []), k])
  }))
  const triangles: number[] = []
  coarse.faces.forEach((f, k) => {
    const quads = fine.faces.slice(4 * k, 4 * k + 4)
    if (!plain[k]) {
      for (const [a, b, c, d] of quads) triangles.push(a, b, c, a, c, d)
      return
    }
    // Keep an edge midpoint only where the neighbour is fine, so no crack opens.
    const rim = f.flatMap((v, i) => {
      const beside = owner.get(key(v, f[(i + 1) % f.length]))!
      return beside.length === 2 && beside.every((n) => plain[n]) ? [v] : [v, quads[i][1]]
    })
    if (rim.length === 4) triangles.push(rim[0], rim[1], rim[2], rim[0], rim[2], rim[3])
    else rim.forEach((v, i) => triangles.push(quads[0][2], v, rim[(i + 1) % rim.length]))
  })
  return { triangles, used: [...new Set(triangles)].sort((a, b) => a - b) }
}

function cageBuffer(cage: Cage, top: Topology): Float32Array {
  let full = top.halfCount
  for (let i = 0; i < top.halfCount; i++) full = Math.max(full, top.mirror[i] + 1)
  const out = new Float32Array(full * 3)
  cage.points.forEach((p, i) => {
    out.set(p, i * 3)
    if (top.mirror[i] !== i) out.set([-p[0], p[1], p[2]], top.mirror[i] * 3)
  })
  return out
}

// Subdivision rounds everything off; pull the cage until the measured points sit where the person's sizes say.
const smooth = ['v', 'n', 'g', 'prn', 'sn', 'sl', 'pg', 'gn', 'zy', 'go', 'ft', 'al', 'op', 'eu', 'tr']
const local = ['en', 'ex', 'ch', 'sto', 'stoLow']

function correct(cage: Cage, top: Topology, ring: V3[]) {
  // The neck already ends on the ring: what moves the face must not move it off again.
  const front = ring[0], back = ring[RING / 2]
  const free = (p: V3) => smoothstep(4, 34, p[1] - lerp(back[1], front[1], (p[2] - back[2]) / (front[2] - back[2])))
  for (let pass = 0; pass < 2; pass++) {
    const buffer = cageBuffer(cage, top)
    const from: V3[] = [], to: V3[] = []
    for (const name of smooth) {
      const p = applyRow(top.matrix, cage.named[name], buffer)
      const t = cage.targets[name]
      const goal: V3 = [t[0] === 0 ? 0 : t[0], t[1], t[2]]
      // Widths are what the tables measure; keep height and depth of side points as sculpted.
      if (name === 'zy' || name === 'eu' || name === 'ft') goal.splice(1, 2, p[1], p[2])
      if (name === 'v') goal[2] = p[2]
      from.push(p)
      to.push(goal)
      if (p[0] > 1) {
        from.push([-p[0], p[1], p[2]])
        to.push([-goal[0], goal[1], goal[2]])
      }
    }
    const warp = createWarp(from, to, 2)
    cage.points.forEach((p, i) => {
      const q = mix(p, warp(p), free(p))
      cage.points[i] = p[0] === 0 ? [0, q[1], q[2]] : q
    })
    cage.eye = { centre: [cage.eye.centre[0], ...(warp(cage.eye.centre).slice(1) as [number, number])] } // the globe goes where its lids go
  }
  // Corners and lip borders are small: move what is around each one with it, or a single point stands out as a spike.
  for (let pass = 0; pass < 4; pass++) {
    const buffer = cageBuffer(cage, top)
    const moves = local.map((name) => ({ at: cage.points[cage.named[name]], miss: sub(cage.targets[name], applyRow(top.matrix, cage.named[name], buffer)) }))
    cage.points.forEach((p, i) => {
      let q = p, sum = 0, move: V3 = [0, 0, 0]
      for (const { at, miss } of moves) {
        const w = Math.exp(-(((p[0] - at[0]) / 7) ** 2) - ((p[1] - at[1]) / 5) ** 2 - ((p[2] - at[2]) / 9) ** 2)
        sum += w
        move = add(move, scale(miss, w))
      }
      if (sum > 1e-4) q = add(p, scale(move, 1 / Math.max(1, sum)))
      cage.points[i] = p[0] === 0 ? [0, q[1], q[2]] : q
    })
  }
}

export type Head = SkinnedPart & {
  seam: Uint32Array
  shape: Shape
  /** finer than `region`: which zone of the face, for colour and material */
  zone: Uint8Array
  landmarks: Record<string, V3> // metres
  eyes: V3[] // left, right eyeball centres, metres
  flow: Uint32Array // edge flow, for the preview
  origin: V3 // head frame origin, metres
  lashes: V3[][] // per eye and lid: upper left, lower left, upper right, lower right
  wet: V3[][] // the same, along the edge that touches the globe
}

const ringPoints = (ring: NeckRing): V3[] =>
  Array.from({ length: RING }, (_, i): V3 => [ring.positions[i * 3], ring.positions[i * 3 + 1], ring.positions[i * 3 + 2]])

function prepare(person: Person) {
  const shape = shapeOf(person)
  const body = measure(person)
  const neck = neckRing(body)
  const ring = ringPoints(neck)
  // Head frame: y = 0 at the ear canals; in depth the skull is centred over the neck where the body puts it.
  const marks = landmarks(shape), { g, op } = marks
  const origin: V3 = [0, body.head.tragionY, body.head.centreZ - (g[2] + op[2]) / 2000]
  const local = ring.map((p) => scale(sub(p, origin), 1000))
  const ups = ring.map((_, i): V3 => [neck.tangents[i * 3], neck.tangents[i * 3 + 1], neck.tangents[i * 3 + 2]])
  const cage = buildCage(shape, local, ups)
  topology ??= buildTopology(cage)
  correct(cage, topology, local)
  return { shape, cage, neck, ring, origin, marks, top: topology }
}

// No face is a mirror image: small odd fields, the same for skin and eyeballs.
function asymmetryField(seed: number): (p: V3) => V3 {
  const random = createRng(seed, 'face.asymmetry')
  const [a, b, c, d, e] = Array.from({ length: 5 }, () => random.normal())
  return (p) => {
    const face = smoothstep(-105, -60, p[1])
    const side = Math.max(-1, Math.min(1, p[0] / 45))
    const eyeBand = Math.exp(-(((p[1] - 18) / 28) ** 2))
    const mouthBand = Math.exp(-(((p[1] + 48) / 24) ** 2))
    const low = Math.exp(-(((p[1] + 45) / 55) ** 2))
    return [
      p[0] + face * (c * 1.1 * low + e * 0.5 * side * eyeBand),
      p[1] + face * side * (a * 0.8 * eyeBand + b * 0.9 * mouthBand),
      p[2] + face * side * d * 0.9,
    ]
  }
}

/** The measured points only, without building the mesh. Metres. */
export function headLandmarks(person: Person): Record<string, V3> {
  const { cage, top, origin } = prepare(person)
  const buffer = cageBuffer(cage, top)
  const out: Record<string, V3> = {}
  for (const [name, v] of Object.entries(cage.named)) {
    out[name] = add(origin, scale(applyRow(top.matrix, v, buffer), 0.001))
  }
  return out
}

export function buildHead(person: Person): Head {
  const { shape, cage, neck, ring, origin, marks, top } = prepare(person)
  const buffer = cageBuffer(cage, top)
  const fold = foldsOf(shape, marks)
  const total = top.count + RING
  const positions = new Float32Array(total * 3)
  const local: V3[] = []
  const field = asymmetryField(person.seed)
  const eyes = [cage.eye, { centre: [-cage.eye.centre[0], cage.eye.centre[1], cage.eye.centre[2]] as V3 }]
  for (let i = 0; i < top.count; i++) {
    let p = applyRow(top.matrix, i, buffer)
    p = fold(neckMuscles(p, shape, person.sex))
    for (const eye of eyes) p = insideEye(eye, p, 0.2)
    local.push(p)
    positions.set(add(origin, scale(field(p), 0.001)), i * 3)
  }
  ring.forEach((p, i) => positions.set(p, (top.count + i) * 3))
  const indices = stitch(positions, top, ring)
  settle(positions, neck, ring)
  relax(positions, indices, top.count)

  const zone = new Uint8Array(total)
  zone.set(top.region)
  const region = new Uint8Array(total).fill(regionId('skin'))
  const uvs = new Float32Array(total * 2)
  const skinIndex = new Uint16Array(total * 4)
  const skinWeight = new Float32Array(total * 4)
  const bones = [bone('head'), bone('jaw'), bone('neck_01'), bone('neck_02')]
  const jawFull = new Float32Array(cageBuffer(cage, top).length)
  cage.jaw.forEach((w, i) => (jawFull[i * 3] = jawFull[top.mirror[i] * 3] = w))
  const ringFront = ring[0][1], ringBack = ring[RING / 2][1], halfDepth = (ring[0][2] - ring[RING / 2][2]) / 2
  const centreZ = (ring[0][2] + ring[RING / 2][2]) / 2
  for (let i = 0; i < total; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
    if (zone[i] === Region.lip) region[i] = regionId('lip')
    if (zone[i] === Region.ear) region[i] = regionId('ear')
    if (zone[i] === Region.scalp) region[i] = regionId('scalp')
    uvs[i * 2] = Math.abs(Math.atan2(x, z - centreZ)) / Math.PI
    uvs[i * 2 + 1] = (y - ringFront) / (person.height - ringFront)
    skinIndex.set(bones, i * 4)
    if (i >= top.count) {
      const k = i - top.count
      skinWeight.set([0, 0, neck.weights[k * 2], neck.weights[k * 2 + 1]], i * 4)
      continue
    }
    const jaw = applyRow(top.matrix, i, jawFull)[0]
    // Above the ring the neck gives way to the head over four centimetres.
    const t = Math.max(-1, Math.min(1, (z - centreZ) / halfDepth))
    const above = y - (ringBack + (ringFront - ringBack) * (t + 1) / 2)
    const head = Math.max(jaw, smoothstep(0, 0.045, above))
    skinWeight.set([head * (1 - jaw), head * jaw, (1 - head) * 0.2, (1 - head) * 0.8], i * 4)
  }

  const landmarks: Record<string, V3> = {}
  for (const [name, v] of Object.entries(cage.named)) landmarks[name] = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
  const limit = (v: number): V3 => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
  const bothEyes = (lines: number[][]) => [...lines.map((line) => line.map(limit)), ...lines.map((line) => line.map((v) => limit(top.mirror[v])))]
  return {
    shape, positions, indices, uvs, skinIndex, skinWeight, region, zone, landmarks, origin, lashes: bothEyes(cage.lashes), wet: bothEyes(cage.wet),
    morphs: {},
    flow: top.flow,
    seam: Uint32Array.from({ length: RING }, (_, i) => top.count + i),
    eyes: eyes.map((e) => add(origin, scale(field(e.centre), 0.001))),
  }
}

// Sternocleidomastoid from behind the ear to beside the notch of the chest, and the larynx.
function neckMuscles(p: V3, shape: Shape, sex: number): V3 {
  if (p[1] > -40) return p
  const lean = 1 - smoothstep(380, 440, shape.neckGirth) * 0.6
  const top: V3 = [50, -38, -24], bottom: V3 = [14, -175, 34]
  const x = Math.abs(p[0])
  const d = sub(bottom, top)
  const t = Math.max(0, Math.min(1, ((x - top[0]) * d[0] + (p[1] - top[1]) * d[1] + (p[2] - top[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)))
  // Distance measured across the neck surface, ignoring depth so the band follows the skin.
  const near = Math.hypot(x - (top[0] + d[0] * t), (p[2] - (top[2] + d[2] * t)) * 0.55)
  const under = smoothstep(-55, -100, p[1])
  const band = Math.exp(-((near / 10) ** 2)) * 3.2 * lean * under
  const hollow = Math.exp(-(((near - 19) / 9) ** 2)) * 1.2 * lean * under
  const radial = Math.hypot(p[0], p[2] + 14) || 1
  const push = band - hollow
  const larynx = Math.exp(-((p[0] / 9) ** 2) - (((p[1] + 122) / 10) ** 2)) * (p[2] > 0 ? 1 : 0) * sex * 3.5 * lean
  return [p[0] + (p[0] / radial) * push, p[1], p[2] + ((p[2] + 14) / radial) * push + larynx]
}

// The open edge at the bottom of the subdivided head, in order round the neck from the front.
let edge: number[] = []

// Join the subdivided bottom edge to the 48 ring vertices.
let stitched: Uint32Array | undefined
function stitch(positions: Float32Array, top: Topology, ring: V3[]): Uint32Array {
  if (stitched) return stitched
  const edges = new Map<string, [number, number]>()
  for (let t = 0; t < top.indices.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = top.indices[t + e], b = top.indices[t + ((e + 1) % 3)]
      if (edges.has(`${b},${a}`)) edges.delete(`${b},${a}`)
      else edges.set(`${a},${b}`, [a, b])
    }
  }
  const next = new Map([...edges.values()].map(([a, b]) => [a, b]))
  const loop: number[] = [next.keys().next().value!]
  while (next.get(loop[loop.length - 1]) !== loop[0]) loop.push(next.get(loop[loop.length - 1])!)
  const centre = ring.reduce((c, p) => add(c, scale(p, 1 / ring.length)), [0, 0, 0] as V3)
  const angle = (i: number) => Math.atan2(positions[i * 3] - centre[0], positions[i * 3 + 2] - centre[2])
  // Order the edge loop by angle, starting at the front and going towards +x like the ring.
  if (Math.sin(angle(loop[1]) - angle(loop[0])) < 0) loop.reverse()
  let start = 0
  loop.forEach((v, i) => {
    if (Math.abs(angle(v)) < Math.abs(angle(loop[start]))) start = i
  })
  edge = [...loop.slice(start), ...loop.slice(0, start)]
  const rim = Array.from({ length: RING }, (_, i) => top.count + i)
  // Both loops are walked by their share of the way round, so no triangle leans across the others on anybody.
  const triangles: number[] = []
  let i = 0, j = 0
  while (i < edge.length || j < rim.length) {
    const takeEdge = j >= rim.length || (i < edge.length && (i + 1) / edge.length <= (j + 1) / rim.length)
    if (takeEdge) {
      triangles.push(edge[i % edge.length], rim[j % rim.length], edge[(i + 1) % edge.length])
      i++
    } else {
      triangles.push(edge[i % edge.length], rim[j % rim.length], rim[(j + 1) % rim.length])
      j++
    }
  }
  stitched = new Uint32Array([...top.indices, ...triangles])
  return stitched
}

// Lay the bottom edge on the ring, 6 mm up the neck, each vertex at its own share of the way round.
function settle(positions: Float32Array, neck: NeckRing, ring: V3[]) {
  const tangent = (j: number): V3 => [neck.tangents[j * 3], neck.tangents[j * 3 + 1], neck.tangents[j * 3 + 2]]
  edge.forEach((v, i) => {
    const s = (i / edge.length) * RING, k = Math.floor(s), next = (k + 1) % RING
    positions.set(add(mix(ring[k], ring[next], s - k), scale(mix(tangent(k), tangent(next), s - k), 0.006)), v * 3)
  })
}

// The rows above the edge relax between it and the neck, more the nearer they are, so no fold runs along the seam.
let band: { v: number; around: number[]; share: number }[] | undefined
function relax(positions: Float32Array, indices: Uint32Array, count: number) {
  if (!band) {
    const neighbours = Array.from({ length: count + RING }, () => new Set<number>())
    for (let t = 0; t < indices.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = indices[t + e], b = indices[t + ((e + 1) % 3)]
      neighbours[a].add(b)
      neighbours[b].add(a)
    }
    band = []
    const seen = new Set(edge)
    let front = edge
    const DEEP = 14
    for (let depth = 1; depth < DEEP; depth++) {
      const next = [...new Set(front.flatMap((v) => [...neighbours[v]]))].filter((v) => v < count && !seen.has(v))
      for (const v of next) seen.add(v), band.push({ v, around: [...neighbours[v]], share: 0.6 * (1 - depth / DEEP) })
      front = next
    }
  }
  for (let pass = 0; pass < 10; pass++) {
    for (const { v, around, share } of band) {
      for (let k = 0; k < 3; k++) {
        let sum = 0
        for (const n of around) sum += positions[n * 3 + k]
        positions[v * 3 + k] += (sum / around.length - positions[v * 3 + k]) * share
      }
    }
  }
}

export { Region }
