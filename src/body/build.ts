import { measure, type Measures } from '../person/measure.ts'
import { NECK_RING, neckRing } from '../person/neck.ts'
import { regionId, vertexNormals, type SkinnedPart } from '../person/part.ts'
import type { Person } from '../person/person.ts'
import { headStandin } from './headStandin.ts'
import { clamp } from '../person/person.ts'
import { girth, targets } from './calibrate.ts'
import { neighbours, smooth } from './smooth.ts'
import { buildCage, denseWeights, GROUPS, type Cage } from './cage.ts'
import { BONES } from './skeleton.ts'
import { subdivision, type Subdivision } from './subdivide.ts'
import { orient, signedVolume } from './topology.ts'

interface Topology {
  sub: Subdivision
  indices: Uint32Array
  region: Uint8Array
  seam: Uint32Array
  /** 1 for each triangle that is part of the shorts or the top */
  cloth: Uint8Array
  /** quad edges, for the edge view */
  edges: Uint32Array
  near: Uint32Array[]
  /** each named ring of the cage on the refined mesh */
  stations: { name: string; ids: number[] }[]
}

let cached: Topology | undefined

/** The connectivity never depends on the person, so it is analysed once. */
function topology(cage: Cage, positions: (sub: Subdivision) => Float32Array): Topology {
  if (cached) return cached
  const flip = orient(cage.faces)
  const faces = cage.faces.map((f, i) => (flip[i] ? [...f].reverse() : f))
  let sub = subdivision(faces, cage.vertices.length)
  const triangulate = () => {
    const out = new Uint32Array(sub.faces.length * 6)
    sub.faces.forEach((q, i) => out.set([q[0], q[1], q[2], q[0], q[2], q[3]], i * 6))
    return out
  }
  let indices = triangulate()
  if (signedVolume(positions(sub), indices) < 0) {
    sub = subdivision(faces.map((f) => [...f].reverse()), cage.vertices.length)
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
  const stations = cage.stations.map(({ name, ids }) => ({ name, ids: ids.flatMap((id, i) => [id, sub.edge(id, ids[(i + 1) % ids.length])]) }))
  cached = { sub, indices, region, seam, cloth: Uint8Array.from(cloth), edges: new Uint32Array(edges), near: neighbours(sub.faces, sub.vertexCount), stations }
  return cached
}

export interface Body extends SkinnedPart {
  measures: Measures
  seam: Uint32Array
  edges: Uint32Array
  cloth: Uint8Array
  /** radial factor the volume asked for; far from 1 means the girths and the weight disagree */
  swell: number
  /** where each vertex's ray starts and which anatomy it follows */
  origins: Float32Array
  groups: Float32Array
}

function cageArray(cage: Cage, stride: number, value: (v: Cage['vertices'][number]) => ArrayLike<number>): Float32Array {
  const out = new Float32Array(cage.vertices.length * stride)
  cage.vertices.forEach((v, i) => out.set(value(v), i * stride))
  return out
}

/**
 * Brings each measured ring to its targets: the tape sets the girth, on a ring with calipers only by filling
 * or hollowing its diagonals, and then the calipers set breadth and depth, which have the last word. Between rings the factors are
 * spread smoothly.
 */
function calibrate(cage: Cage, topo: Topology, measures: Measures, positions: Float32Array, origins: Float32Array, groups: Float32Array): void {
  const goal = targets(measures)
  const near = cageNeighbours(cage)
  const count = positions.length / 3
  const follow = new Float32Array(count)
  for (let i = 0; i < count; i++) for (let g = 0; g < GROUPS.length; g++) follow[i] = Math.min(1, follow[i] + groups[i * GROUPS.length + g])

  const spread = (set: (factor: Float32Array, held: Uint8Array) => void, rest: number) => {
    const factor = new Float32Array(cage.vertices.length).fill(rest)
    const held = new Uint8Array(cage.vertices.length)
    cage.vertices.forEach((v, i) => (held[i] = v.groups.length ? 0 : 1))
    set(factor, held)
    for (let round = 0; round < 36; round++) {
      for (let i = 0; i < factor.length; i++) {
        if (held[i]) continue
        let sum = 0
        for (const j of near[i]) sum += factor[j]
        factor[i] = sum / near[i].length
      }
    }
    return topo.sub.apply(factor, 1)
  }
  const extent = (ids: number[], c: number) => {
    let low = Infinity, high = -Infinity
    for (const id of ids) (low = Math.min(low, positions[id * 3 + c])), (high = Math.max(high, positions[id * 3 + c]))
    return [low, high]
  }

  for (let pass = 0; pass < 3; pass++) {
    // girth
    const tape = spread((factor, held) => {
      topo.stations.forEach((station, s) => {
        const target = goal[station.name.replace(/_[lr]$/, '')]
        if (!target) return
        const ratio = target / girth(positions, station.ids) - 1
        const fixed = cage.stations[s].width !== undefined
        for (const id of cage.stations[s].ids) (factor[id] = 1 + (fixed ? clamp(ratio * 1.2, -0.05, 0.035) : clamp(ratio, -0.3, 0.4))), (held[id] = 1)
      })
    }, 1)
    const corner = spread((factor, held) => {
      factor.fill(0)
      cage.stations.forEach((station) => {
        for (const id of station.ids) (factor[id] = station.width === undefined ? 0 : 1), (held[id] = 1)
      })
    }, 0)
    for (let i = 0; i < count; i++) {
      const x = positions[i * 3] - origins[i * 3], z = positions[i * 3 + 2] - origins[i * 3 + 2]
      const diagonal = (2 * x * z / (x * x + z * z || 1)) ** 2
      const k = 1 + (tape[i] - 1) * follow[i] * (1 - corner[i] + corner[i] * diagonal)
      for (let c = 0; c < 3; c++) positions[i * 3 + c] = origins[i * 3 + c] + (positions[i * 3 + c] - origins[i * 3 + c]) * k
    }
    // breadth and depth
    for (const [c, key] of [[0, 'width'], [2, 'depth']] as const) {
      const move = spread((factor, held) => {
        factor.fill(0)
        cage.stations.forEach((station, s) => {
          const target = station[key]
          if (!target) return
          const [low, high] = extent(topo.stations[s].ids, c)
          const change = clamp(target / (high - low), 0.75, 1.3) - 1
          for (const id of cage.stations[s].ids) (factor[id] = change), (held[id] = 1)
        })
        // rings without calipers, away from the trunk, stay as drawn
        for (let i = 0; i < cage.vertices.length; i++) if (!cage.vertices[i].groups.includes('trunk')) held[i] = 1
      }, 0)
      const holds = spread((factor, held) => {
        factor.fill(0)
        cage.stations.forEach((station, s) => {
          if (c !== 2 || !station.hold) return
          const [low, high] = extent(topo.stations[s].ids, 2)
          for (const id of cage.stations[s].ids) (factor[id] = ((station.hold === 'back' ? low : high) - cage.vertices[id].o[2]) || 1e-9), (held[id] = 1)
        })
      }, 0)
      for (let i = 0; i < count; i++) {
        const from = c === 0 ? 0 : origins[i * 3 + 2] + holds[i]
        positions[i * 3 + c] = from + (positions[i * 3 + c] - from) * (1 + move[i] * follow[i])
      }
    }
  }
}

/** Widens the blend between bones on the trunk and limbs; hands and feet keep their crisp joints. */
function soften(weights: Float32Array, stride: number, near: Uint32Array[], groups: Float32Array, rounds: number) {
  const count = near.length
  const moving: number[] = []
  for (let i = 0; i < count; i++) {
    let follow = 0
    for (let g = 0; g < GROUPS.length; g++) follow += groups[i * GROUPS.length + g]
    if (follow >= 0.5) moving.push(i)
  }
  // only a few bones move any vertex, so each keeps the list of the ones it has
  const held: number[][] = Array.from({ length: count }, (_, i) => {
    const list: number[] = []
    for (let b = 0; b < stride; b++) if (weights[i * stride + b]) list.push(b)
    return list
  })
  const next = weights.slice()
  const sum = new Float32Array(stride)
  const lists = held.slice()
  for (let round = 0; round < rounds; round++) {
    for (const i of moving) {
      const list: number[] = []
      const add = (b: number, w: number) => {
        if (!sum[b]) list.push(b)
        sum[b] += w
      }
      for (const b of held[i]) add(b, weights[i * stride + b] / 2)
      const share = 0.5 / near[i].length
      for (const j of near[i]) for (const b of held[j]) add(b, weights[j * stride + b] * share)
      for (const b of list) (next[i * stride + b] = sum[b]), (sum[b] = 0)
      lists[i] = list
    }
    for (const i of moving) {
      held[i] = lists[i]
      for (const b of held[i]) weights[i * stride + b] = next[i * stride + b]
    }
  }
}

let cageNear: Uint32Array[] | undefined
const cageNeighbours = (cage: Cage) => (cageNear ??= neighbours(cage.faces, cage.vertices.length))

export function buildBody(person: Person): Body {
  const measures = measure(person)
  const cage = buildCage(person, measures)
  const flat = cageArray(cage, 3, (v) => v.p)
  const topo = topology(cage, (sub) => sub.apply(flat, 3))
  const { sub } = topo
  const positions = sub.apply(flat, 3)
  const origins = sub.apply(cageArray(cage, 3, (v) => v.o), 3)
  const groups = sub.apply(cageArray(cage, GROUPS.length, (v) => GROUPS.map((g) => (v.groups.includes(g) ? 1 : 0))), GROUPS.length)
  calibrate(cage, topo, measures, positions, origins, groups)

  const ring = neckRing(measures)
  const head = headStandin(measures)
  // one radial factor on the fitted surface makes the whole closed body hold the volume its weight asks for
  const fitted = positions.slice()
  const swell = (k: number) => {
    for (let i = 0; i < sub.vertexCount; i++) {
      let follow = 0
      for (let g = 0; g < GROUPS.length; g++) follow += groups[i * GROUPS.length + g]
      follow = Math.min(1, follow)
      for (let c = 0; c < 3; c++) positions[i * 3 + c] = fitted[i * 3 + c] + (fitted[i * 3 + c] - origins[i * 3 + c]) * (k - 1) * follow
    }
    topo.seam.forEach((v, i) => positions.set(ring.positions.subarray(i * 3, i * 3 + 3), v * 3))
    return signedVolume(positions, topo.indices) + signedVolume(head.positions, head.indices)
  }
  const k0 = 1, k1 = 1.04
  const v0 = swell(k0), v1 = swell(k1)
  const k = clamp(k0 + ((measures.volume - v0) * (k1 - k0)) / (v1 - v0), 0.9, 1.12)
  swell(k)
  topo.seam.forEach((v, i) => positions.set(ring.positions.subarray(i * 3, i * 3 + 3), v * 3))
  // thighs that meet press against each other at the middle instead of passing through
  for (let i = 0; i < sub.vertexCount; i++) {
    const left = groups[i * GROUPS.length + GROUPS.indexOf('leg_l')], right = groups[i * GROUPS.length + GROUPS.indexOf('leg_r')]
    if (left > 0.5 && !right) positions[i * 3] = Math.max(positions[i * 3], 0.0015)
    if (right > 0.5 && !left) positions[i * 3] = Math.min(positions[i * 3], -0.0015)
  }

  const count = sub.vertexCount
  const region = topo.region.slice()
  const worn = new Float32Array(count)
  topo.indices.forEach((v, i) => topo.cloth[(i / 3) | 0] && (worn[v] = 1))
  const skin = regionId('skin'), garment = regionId('garment')
  for (let i = 0; i < count; i++) if (region[i] === skin && worn[i]) region[i] = garment
  // cloth bridges the small hollows and stands a little off the skin
  smooth(positions, topo.near, worn, 2)
  const normals = vertexNormals(positions, topo.indices)
  for (let i = 0; i < count; i++) if (worn[i]) for (let c = 0; c < 3; c++) positions[i * 3 + c] += normals[i * 3 + c] * 0.0018
  // rays of the vertices between the legs can run down an inner thigh; the middle stays at crotch height
  for (let i = 0; i < sub.vertexCount; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1]
    if (Math.abs(x) < 0.001 && y > person.height * 0.25 && y < measures.heights.crotch - 0.006) positions[i * 3 + 1] = measures.heights.crotch - 0.006
  }

  const dense = sub.apply(denseWeights(cage), BONES.length)
  soften(dense, BONES.length, topo.near, groups, 6)
  // the hip turns furthest of all joints under the most skin, so its blend is the widest
  const hips = new Float32Array(count * GROUPS.length)
  const { joints, heights } = measures
  for (let i = 0; i < count; i++) {
    const y = positions[i * 3 + 1]
    if (y > heights.crotch - 0.12 * person.height / 1.7 && y < joints.hip[1] + 0.09) hips[i * GROUPS.length] = 1
  }
  soften(dense, BONES.length, topo.near, hips, 14)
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
  topo.seam.forEach((v, i) => {
    skinIndex.set([BONES.indexOf('neck_01'), BONES.indexOf('neck_02'), 0, 0], v * 4)
    skinWeight.set([ring.weights[i * 2], ring.weights[i * 2 + 1], 0, 0], v * 4)
  })

  const uvs = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    uvs[i * 2] = 0.5 + Math.atan2(positions[i * 3], positions[i * 3 + 2]) / (2 * Math.PI)
    uvs[i * 2 + 1] = positions[i * 3 + 1] / person.height
  }
  return { positions, indices: topo.indices, uvs, skinIndex, skinWeight, region, morphs: {}, seam: topo.seam, measures, edges: topo.edges, cloth: topo.cloth, swell: k, origins, groups }
}
