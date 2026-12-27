// The control cage of one head: fixed topology, positions from the person's landmarks.
import { add, clamp, distance, lerp, mix, normalize, scale, smoothstep, sub, type V3 } from './math.ts'
import { formOf } from './form.ts'
import { landmarks } from './landmarks.ts'
import type { Shape } from './shape.ts'
import { COLUMNS, FRONT, SIDE, backPoint, bridgeEdge, crown, front, sidePoint } from './sculpt.ts'
import { CORNER, POINTS, mouthCurves } from './mouth.ts'
import { SPOKES, attached, earRings } from './ear.ts'
import { WIDEST, noseCurves } from './nose.ts'

export const Region = { skin: 0, scalp: 1, lip: 2, lid: 3, ear: 4, nostril: 5, mouth: 6 } as const

export const EYE_RADIUS = 12.0
const CORNEA_FORWARD = 5.3
const CORNEA_RADIUS = 7.8

export type Eye = { centre: V3 }

// Depth of the eyeball surface (sclera and cornea) plus a clearance, at (x, y); null beside the globe.
export function eyeSurface(eye: Eye, x: number, y: number, clearance: number): number | null {
  const dx = x - eye.centre[0], dy = y - eye.centre[1]
  const at = (z: number, r: number) => {
    const s = (r + clearance) ** 2 - dx * dx - dy * dy
    return s > 0 ? z + Math.sqrt(s) : null
  }
  const sclera = at(eye.centre[2], EYE_RADIUS), cornea = at(eye.centre[2] + CORNEA_FORWARD, CORNEA_RADIUS)
  return sclera === null ? cornea : cornea === null ? sclera : Math.max(sclera, cornea)
}

export function insideEye(eye: Eye, p: V3, clearance: number): V3 {
  let out = p
  for (const [dz, r] of [[0, EYE_RADIUS], [CORNEA_FORWARD, CORNEA_RADIUS]]) {
    const c: V3 = [eye.centre[0], eye.centre[1], eye.centre[2] + dz]
    const d = sub(out, c), l = Math.hypot(...d)
    if (l < r + clearance) out = add(c, scale(d, (r + clearance) / l))
  }
  return out
}

export type Cage = {
  points: V3[]
  region: number[]
  plain: boolean[] // low on the vault, where the surface is nearly flat and can stay a level coarser
  jaw: number[] // share of the jaw bone, 0..1
  faces: number[][]
  named: Record<string, number>
  targets: Record<string, V3>
  eye: Eye
  lashes: number[][] // along each lid where the lashes stand, upper and lower, inner corner to outer
  wet: number[][] // the same along the edge that touches the globe
}

export function buildCage(shape: Shape, ring: V3[], ups: V3[]): Cage {
  const marks = landmarks(shape)
  const form = formOf(shape, marks)

  const points: V3[] = [], region: number[] = [], jaw: number[] = [], faces: number[][] = [], plain: boolean[] = []
  // The jaw carries what is below the mouth line and in front of the hinge.
  const jawAt = (p: V3) => smoothstep(marks.sto[1] + 4, marks.sto[1] - 22, p[1]) * smoothstep(5, 55, p[2]) *
    smoothstep(marks.gn[1] - 22, marks.gn[1] - 2, p[1])
  const named: Record<string, number> = {}
  const vertex = (p: V3, r: number = Region.skin, flat = false) => {
    points.push(p)
    region.push(r)
    plain.push(flat)
    jaw.push(jawAt(p))
    return points.length - 1
  }
  const onMidline = (p: V3) => (Math.abs(p[0]) < 1e-6 ? ([0, p[1], p[2]] as V3) : p)

  const templateAt = (u: number, j: number): V3 =>
    u <= FRONT ? front[j][u] : u <= FRONT + SIDE ? sidePoint(j, u - FRONT) : backPoint(j, u - FRONT - SIDE)
  const grid = new Map<number, number>()
  const at = (u: number, j: number) => {
    const key = j * COLUMNS + u
    let v = grid.get(key)
    if (v === undefined) {
      const p = templateAt(u, j)
      const hair = j === 0 || (u > FRONT + 1 && j <= 2) || (u >= FRONT + SIDE - 1 && j <= 11)
      v = vertex(onMidline(form(p)), hair ? Region.scalp : Region.skin, hair && p[1] < 82)
      grid.set(key, v)
    }
    return v
  }
  const inHole = (u: number, j: number) =>
    (u >= 1 && u < 5 && j >= 3 && j < 5) || (u < 3 && j >= 5 && j < 11) || (u === 0 && j >= 3 && j < 5) ||
    (u >= 8 && u < 10 && j >= 3 && j < 8)
  const ROWS = front.length
  for (let j = 0; j < ROWS - 1; j++) {
    for (let u = 0; u < COLUMNS - 1; u++) {
      if (!inHole(u, j)) faces.push([at(u, j), at(u, j + 1), at(u + 1, j + 1), at(u + 1, j)])
    }
  }

  // Bone and fat are drawn finer than the rows of the cheek can carry: even them out before the features are cut in.
  for (let pass = 0; pass < 3; pass++) {
    const moved: [number, V3][] = []
    for (let j = 5; j <= 12; j++) for (let u = 2; u <= FRONT + 1; u++) {
      const ring = [[u - 1, j], [u + 1, j], [u, j - 1], [u, j + 1]].map(([a, b]) => grid.get(b * COLUMNS + a))
      const v = grid.get(j * COLUMNS + u)
      if (v === undefined || ring.some((n) => n === undefined)) continue
      moved.push([v, mix(points[v], ring.reduce((c, n) => add(c, scale(points[n!], 0.25)), [0, 0, 0] as V3), 0.35)])
    }
    for (const [v, p] of moved) points[v] = p
  }

  // Top of the skull: a grid between the hairline loop and the sagittal curve.
  const U = COLUMNS - 1
  const rim = (u: number) => templateAt(u, 0)
  const mid = (b: number): V3 => (b === 0 ? rim(0) : b === SIDE ? rim(U) : crown[b - 1])
  const cap: number[][] = []
  for (let a = 0; a <= FRONT; a++) {
    cap[a] = []
    for (let b = 0; b <= SIDE; b++) {
      if (b === 0) cap[a][b] = at(a, 0)
      else if (a === FRONT) cap[a][b] = at(FRONT + b, 0)
      else if (b === SIDE) cap[a][b] = at(U - a, 0)
      else {
        const s = a / FRONT
        let p: V3
        // A round dome from the sagittal curve down to the side: an elliptic arc.
        const side = rim(FRONT + b)
        const high = mid(b)
        const angle = (s * Math.PI) / 2
        p = a === 0 ? high : [
          side[0] * Math.sin(angle) ** 0.95,
          side[1] + (high[1] - side[1]) * Math.cos(angle) ** 0.98,
          lerp(high[2], side[2], s * s),
        ]
        cap[a][b] = vertex(onMidline(form(p)), Region.scalp, p[1] < 82)
      }
    }
  }
  for (let a = 0; a < FRONT; a++) {
    for (let b = 0; b < SIDE; b++) faces.push([cap[a][b], cap[a + 1][b], cap[a + 1][b + 1], cap[a][b + 1]])
  }

  // Neck: the lowest rows run from the jaw line, or the base of the skull, into whatever ring the body hands over.
  // Every column has its own place on the ring, the same on everybody.
  const ringAt = (u: number): [point: V3, up: V3] => {
    const s = (u / (COLUMNS - 1)) * (ring.length / 2), i = Math.min(ring.length / 2 - 1, Math.floor(s))
    return [mix(ring[i], ring[i + 1], s - i), normalize(mix(ups[i], ups[i + 1], s - i))]
  }
  // Row where each column lets go of the sculpt, changing gradually so no crease shows where it does.
  const anchors = [15, 15, 15, 15, 14.8, 14.4, 13.9, 13.3, 12.6, 11.8, 10.9, 10.1, 9.6, 9.4, 9.3, 9.3, 9.3, 9.3]
  const ringY = (u: number) => lerp(ring[0][1], ring[ring.length / 2][1], smoothstep(0, COLUMNS - 1, u))
  for (let u = 0; u < COLUMNS; u++) {
    // A short neck starts higher up the skull, so that the nape always has room to turn in.
    let anchor = anchors[u]
    const height = (a: number) => lerp(points[at(u, Math.floor(a))][1], points[at(u, Math.floor(a) + 1)][1], a % 1)
    while (anchor > 7 && height(anchor) - ringY(u) < 72 * smoothstep(6, 14, u)) anchor -= 0.1
    const from = Math.floor(anchor)
    const above = mix(points[at(u, from)], points[at(u, from + 1)], anchor % 1)
    // The last row lands just above the ring, so the edge has nothing to fold over, and arrives the way the neck runs.
    const [point, up] = ringAt(u)
    const end = add(point, scale(up, 6)), long = distance(above, end)
    const leave = scale(normalize(sub(above, points[at(u, from - 1)])), long * lerp(0.55, 0.2, smoothstep(3, 6, u))), arrive = scale(up, -long * lerp(1.1, 0.7, smoothstep(8, 13, u)))
    for (let row = from + 1; row < ROWS; row++) {
      const t = (row - anchor) / (ROWS - 1 - anchor), s = 1 - t
      const p = add(add(scale(above, (1 + 2 * t) * s * s), scale(leave, t * s * s)), add(scale(end, t * t * (3 - 2 * t)), scale(arrive, t * t * (t - 1))))
      const v = at(u, row)
      points[v] = [u === 0 || u === COLUMNS - 1 ? 0 : p[0], p[1], p[2]]
      jaw[v] = 0
    }
  }

  // The vault and the back of the neck carry no features: relax them so no seam of the grid shows.
  const neighbours = points.map(() => new Set<number>())
  for (const f of faces) f.forEach((a, i) => {
    const b = f[(i + 1) % f.length]
    neighbours[a].add(b)
    neighbours[b].add(a)
  })
  const bare = new Set<number>()
  for (const [key, v] of grid) {
    const u = key % COLUMNS, j = Math.floor(key / COLUMNS)
    if (j <= 1 || (j === 2 && u > 3) || (j >= 9 && j < ROWS - 1 && u >= FRONT + 3) || (j >= 14 && j < ROWS - 1 && u >= 3) || (j >= 12 && j < ROWS - 1 && u >= 5) || (j >= 15 && j < ROWS - 1)) bare.add(v)
  }
  for (const line of cap) for (const v of line) bare.add(v)
  const onSeam = (v: number) => points[v][0] === 0
  for (let pass = 0; pass < 6; pass++) {
    const step = pass % 2 ? -0.5 : 0.55 // alternate so the surface does not shrink
    const moved = [...bare].map((v): [number, V3] => {
      // A midline vertex sees its mirrored neighbours too.
      const around = [...neighbours[v]].flatMap((n) => (onSeam(v) && !onSeam(n) ? [points[n], [-points[n][0], points[n][1], points[n][2]] as V3] : [points[n]]))
      const mean = around.reduce((c, p) => add(c, scale(p, 1 / around.length)), [0, 0, 0] as V3)
      const p = mix(points[v], mean, step)
      return [v, onSeam(v) ? [0, p[1], p[2]] : p]
    })
    for (const [v, p] of moved) points[v] = p
  }

  // Where the forehead turns into the temple nothing but the turn itself shows.
  const turn = [3, 4, 5, 6, 7].flatMap((u) => [cap[Math.min(u, FRONT)][u > FRONT ? u - FRONT : 1], at(u, 0), at(u, 1), at(u, 2)])
  for (let pass = 0; pass < 4; pass++) {
    const moved = turn.map((v): [number, V3] => [v, mix(points[v], [...neighbours[v]].reduce((c, n) => add(c, scale(points[n], 1 / neighbours[v].size)), [0, 0, 0] as V3), 0.4)])
    for (const [v, p] of moved) points[v] = p
  }

  // Loft from a hole boundary inwards: quads between consecutive loops.
  const bridge = (outer: number[], inner: number[], closed: boolean) => {
    const n = closed ? outer.length : outer.length - 1
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % outer.length
      faces.push([outer[i], outer[k], inner[k], inner[i]])
    }
  }

  // ---- eyes
  const { en, ex } = marks
  const eye: Eye = { centre: [(en[0] + ex[0]) / 2 + 0.8, (en[1] + ex[1]) / 2 + 1.1, ex[2] - 7] }
  const boundary = [
    at(1, 3), at(1, 4), at(1, 5), at(2, 5), at(3, 5), at(4, 5), at(5, 5), at(5, 4), at(5, 3), at(4, 3), at(3, 3), at(2, 3),
  ]
  // Along the fissure from the inner corner (0) to the outer (1), in the order of the boundary, twice as fine.
  const lowT = [0.035, 0.1, 0.19, 0.29, 0.4, 0.52, 0.64, 0.75, 0.84, 0.91, 0.97], highT = [0.96, 0.9, 0.82, 0.72, 0.6, 0.49, 0.38, 0.27, 0.18]
  const along: [number, boolean][] = [
    [0.1, true], [0.035, true], [0, true], ...lowT.map((v): [number, boolean] => [v, false]), [1, false], ...highT.map((v): [number, boolean] => [v, true]),
  ]
  const margin = along.map(([t, upper]): V3 => {
    const arc = upper ? Math.pow(Math.sin(Math.PI * Math.pow(t, 0.84)), 0.92 - 0.14 * smoothstep(0.1, 0.5, t)) : -Math.pow(Math.sin(Math.PI * Math.pow(t, 1.12)), 0.78)
    const y = lerp(en[1], ex[1], t) + arc * shape.eyeHeight * (upper ? 0.5 : 0.41)
    return [lerp(en[0], ex[0], t), y, lerp(en[2], ex[2], t)]
  })
  const corner = along.map(([t]) => t === 0 || t === 1)
  // Where the globe turns away the lid leaves it in one soft arc.
  const onEye = (x: number, y: number, clearance: number, floor: number) => {
    const globe = eyeSurface(eye, x, y, clearance) ?? floor - 4
    return Math.max(globe, (globe + floor + Math.hypot(globe - floor, 1.2)) / 2)
  }
  // A hooded lid lets the skin above the crease hang over it; an inner fold covers the corner by the nose.
  const hood = clamp(shape.lidHood, 0, 2.6), inner = clamp(shape.innerFold, 0, 1)
  const hang = (upper: boolean, t: number) => (upper ? hood * Math.sin(Math.PI * clamp(t * 0.72 + 0.12, 0, 1)) : 0)
  const veil = (t: number, upper: boolean) => (upper || t === 0 ? inner * Math.max(0, 1 - t / 0.3) : 0)
  const away = (i: number): V3 => normalize([margin[i][0] - eye.centre[0], (margin[i][1] - eye.centre[1]) * 1.8, 0])
  // Above the upper margin the crease; under the lower one a shallow line where the lid ends.
  const lidCrease = (upper: boolean, t: number) => (upper ? shape.creaseHeight * (0.6 + 0.4 * Math.sin(Math.PI * t)) : 4.4)
  const open = along.map(([t]) => Math.pow(Math.sin(Math.PI * t), 0.5))
  /** A place on the lid: `out` across the skin from its edge, `clearance` in front of the globe. */
  const fissure = (i: number, clearance: number, out: number): V3 => {
    const t = along[i][0], upright = smoothstep(0, 0.24, Math.min(t, 1 - t))
    const n = normalize([(t < 0.5 ? -1 : 1) * (1 - upright), (along[i][1] ? 1 : -1) * upright, 0])
    const x = margin[i][0] + n[0] * out, y = margin[i][1] + n[1] * out
    return [x, y, onEye(x, y, clearance, margin[i][2] - 0.6 + clearance * 0.35)]
  }
  const lidRing = (build: (i: number, upper: boolean, t: number) => V3, kind: number = Region.skin) =>
    along.map(([t, upper], i) => vertex(build(i, upper, t), kind, true))
  const rimOf = (i: number) => (i % 2 ? mix(points[boundary[(i - 1) / 2]], points[boundary[((i + 1) / 2) % 12]], 0.5) : points[boundary[i / 2]])
  // Beyond the outer corner the lids run out into flat skin with a fine groove, not a cord.
  const runOut = (i: number, p: V3): V3 => {
    const t = along[i][0], b = rimOf(i), share = clamp(distance(p, margin[i]) / distance(b, margin[i]), 0, 1)
    const flat = lerp(margin[i][2] + 0.7, b[2], share) - 0.5 * Math.sin(Math.PI * share)
    return [p[0], p[1], lerp(p[2], Math.min(p[2], flat), smoothstep(0.86, 0.98, t))]
  }
  // Over the crease the skin rolls forward; in old eyes it hangs, over sunken ones it falls in.
  const full = clamp(1.7 - 0.35 * shape.socket - 0.5 * shape.ageing, 0.2, 2.6)
  const foldAt = (i: number, upper: boolean, t: number): V3 => {
    const b = rimOf(i), p = fissure(i, upper ? 2.9 : 2.5, corner[i] ? (t ? 4.4 : 3.2) : lidCrease(upper, t) + (upper ? 1.9 : 2.2))
    const z = clamp(p[2], lerp(margin[i][2], b[2], 0.45), b[2] + 4)
    const low = upper ? Math.max(p[1] - hang(upper, t) * 1.9, margin[i][1] + 1.6) : p[1]
    return runOut(i, [lerp(p[0], b[0], 0.1), low, z + hang(upper, t) * 0.9 + (upper ? full * open[i] : 0)])
  }
  const fold = along.map(([t, upper], i) => foldAt(i, upper, t))
  const lidLoops = [
    lidRing((i, upper) => add(mix(rimOf(i), fold[i], 0.52), [0, 0, upper ? 0.6 * full * open[i] : 0])),
    lidRing((i) => fold[i]),
    lidRing((i, upper, t) => {
      const p = fissure(i, upper ? 1.9 - shape.creaseHeight * 0.12 : 2.0, corner[i] ? 2.7 : lidCrease(upper, t))
      return runOut(i, [p[0], p[1] - hang(upper, t) * 0.5, p[2]])
    }),
    lidRing((i, upper, t) => add(runOut(i, fissure(i, upper ? 2.3 : 2.35, corner[i] ? 1.7 : lidCrease(upper, t) * 0.55)), [veil(t, upper) * 1.6, -veil(t, upper) * 0.6, veil(t, upper) * 1.1])),
    lidRing((i, upper, t) => add(fissure(i, 2.1, 0.9), [veil(t, upper) * 1.3, 0, veil(t, upper) * 0.8]), Region.lid),
    lidRing((i) => fissure(i, 1.75, 0.25), Region.lid), // where the lashes stand
    lidRing((i) => fissure(i, 0.35, 0), Region.lid), // the wet edge rests on the globe
    lidRing((i) => {
      const d = away(i), p = fissure(i, 0.2, 0)
      return [p[0] + d[0] * 2.4, p[1] + d[1] * 2.4, p[2] - 2.4]
    }, Region.lid),
  ]
  boundary.forEach((v, i) => {
    const k = (i + 1) % boundary.length
    faces.push([v, boundary[k], lidLoops[0][(2 * i + 2) % along.length], lidLoops[0][2 * i + 1], lidLoops[0][2 * i]])
  })
  for (let i = 1; i < lidLoops.length; i++) bridge(lidLoops[i - 1], lidLoops[i], true)
  const lashLine = lidLoops[5], wetEdge = lidLoops[6]

  // Between two loops with the same ends: the inner one has a point more on every edge of the outer one.
  const refine = (outer: number[], inner: number[]) => {
    for (let i = 0; i + 1 < outer.length; i++) faces.push([outer[i], outer[i + 1], inner[2 * i + 2], inner[2 * i + 1], inner[2 * i]])
  }

  // ---- bridge of the nose: one more column between the midline and the inner corner of the eye
  const edgeHigh = vertex(form(bridgeEdge[0])), edgeLow = vertex(form(bridgeEdge[1]))
  faces.push([at(0, 3), at(0, 4), edgeHigh], [at(0, 3), edgeHigh, at(1, 4), at(1, 3)])
  faces.push([at(0, 4), at(0, 5), edgeLow, edgeHigh], [edgeHigh, edgeLow, at(1, 5), at(1, 4)])

  // ---- skin round the mouth
  const mouth = mouthCurves(shape, marks)
  const lipEdge = [at(0, 11), at(1, 11), at(2, 11), at(3, 11), at(3, 10), at(3, 9), at(2, 9), at(1, 9), at(0, 9)]
  const near = mouth.loop('near')
  // The skin round the mouth starts from the lips, so that they never sit on it like a patch.
  // Outside it, half of the change is handed on to the cheek and the chin.
  const slope = [0.05, 0.08, 0.14, 0.36, 0.42, 0.38]
  const beyond = [[at(0, 12)], [at(1, 12)], [at(2, 12)], [at(3, 12), at(4, 11)], [at(4, 10)], [at(4, 9), at(3, 8)]]
  lipEdge.forEach((v, i) => {
    const p = points[v], q = near[2 * i]
    // Between nose and lip the skin is one gentle plane.
    // On it the two ridges of the philtrum run from the foot of the columella to the peaks of the lip.
    if (i > 6) points[v] = [i === 7 ? shape.philtrumWidth * 0.42 : 0, lerp(marks.sn[1], q[1], 0.52), lerp(marks.sn[2] - 0.6, near[14][2], 0.5) + (i === 8 ? -0.6 : 0.8)]
    else if (i === 6) points[v] = [p[0], lerp(marks.sn[1] - 3, q[1], 0.5), lerp(marks.sn[2] - 6, q[2], 0.55)]
    else {
      const change = (q[2] - slope[i] * Math.hypot(p[0] - q[0], p[1] - q[1]) - p[2]) * 0.85
      points[v] = [p[0], i < 3 ? Math.min(p[1], q[1] - 3.2) : p[1], p[2] + change]
      for (const w of beyond[i]) points[w] = add(points[w], [0, 0, change * 0.5])
    }
  })

  // ---- lower nose: loops from the lip over the wing to the bridge, then rings into the nostril
  const nose = noseCurves(shape, marks, points[at(0, 5)])
  const noseEdge = [
    at(0, 5), edgeLow, at(1, 5), at(2, 5), at(3, 5), at(3, 6), at(3, 7), at(3, 8), at(3, 9), at(2, 9), at(1, 9), at(0, 9),
  ].reverse()
  const crease = nose.loop('crease').reverse()
  // The cheek stands a little proud of the crease it meets.
  const proud = [0, 0, 0, 0.5, 1.6, 1.9, 1.7, 1, 0.4, 0, 0, 0]
  const inside = nose.loop('inside').reverse()
  // Under the nostrils there is no crease: the sill runs straight on into the lip.
  for (let k = 0; k < 4; k++) {
    crease[k] = mix(crease[k], mix(inside[k], points[noseEdge[k]], 0.36), k < 3 ? 1 : 0.5)
  }
  const noseLoops = [noseEdge, crease.map((p, k) => vertex(onMidline(add(mix(p, points[noseEdge[k]], k < 3 ? 0.5 : 0.4), [0, 0, proud[k]]))))]
  for (const p of [crease, inside, nose.loop('wing').reverse(), nose.loop('rim').reverse()]) noseLoops.push(p.map((q) => vertex(q)))
  for (let i = 1; i < noseLoops.length; i++) bridge(noseLoops[i - 1], noseLoops[i], false)
  let ringOfNose = noseLoops[noseLoops.length - 1]
  for (const [size, up, back] of [[1, 0, 0], [0.97, 1.5, 0], [0.92, 5, 1.5], [0.5, 9, 4]]) {
    const next = nose.tube(size, up, back).reverse().map((p) => vertex(p, Region.nostril))
    bridge(ringOfNose, next, true)
    ringOfNose = next
  }
  faces.push([...ringOfNose])
  const [, , , baseLoop, wingLoop] = noseLoops

  // ---- mouth: open loops from the lower midline round the corner to the upper midline
  const lay = (loop: V3[], kind: number = Region.skin) => loop.map((p) => vertex(p, kind, true))
  const far = near.map((p, k): V3 => {
    const e = k % 2 ? mix(points[lipEdge[(k - 1) / 2]], points[lipEdge[(k + 1) / 2]], k === POINTS - 2 ? 0.15 : 0.5) : points[lipEdge[k / 2]]
    return onMidline(mix(p, e, 0.45))
  })
  const [border, wetLine, seam] = [lay(mouth.loop('border'), Region.lip), lay(mouth.loop('wet'), Region.lip), lay(mouth.loop('seam'), Region.lip)]
  const lipLoops = [
    lay(far), lay(near), lay(mouth.loop('roll')), border, lay(mouth.loop('upperThird'), Region.lip), lay(mouth.loop('crest'), Region.lip),
    wetLine, seam, lay(mouth.behind(0.97, 0.4, 4.5), Region.mouth), lay(mouth.behind(1, 7, 12), Region.mouth), lay(mouth.behind(0.8, 8, 30), Region.mouth),
  ]
  for (const ringOfLip of lipLoops.slice(3)) ringOfLip.forEach((v, k) => (jaw[v] = k < CORNER ? 1 : k === CORNER ? 0.5 : 0))
  refine(lipEdge, lipLoops[0])
  for (let i = 1; i < lipLoops.length; i++) bridge(lipLoops[i - 1], lipLoops[i], false)
  const end = lipLoops[lipLoops.length - 1]
  for (let k = 0; k + 1 < CORNER; k++) faces.push([end[k], end[k + 1], end[POINTS - 2 - k], end[POINTS - 1 - k]])
  faces.push([end[CORNER - 1], end[CORNER], end[CORNER + 1]])

  // Between nose, mouth and cheek three patches of the cage meet: even them out, or they show as a raised shelf.
  const between = [...lipLoops[0].slice(1, POINTS - 3), ...lipLoops[1].slice(4, POINTS - 3), ...lipEdge.slice(1, 7), at(3, 8), at(4, 8), at(4, 9), at(4, 10), at(4, 11), at(3, 12), at(5, 9), at(5, 10), ...noseLoops[1].slice(2, 5), noseLoops[2][3]]
  const touching = new Map(between.map((v) => [v, new Set<number>()]))
  for (const f of faces) f.forEach((v, i) => touching.get(v)?.add(f[(i + 1) % f.length]).add(f[(i + f.length - 1) % f.length]))
  for (let pass = 0; pass < 9; pass++) {
    const moved = [...touching].map(([v, set]): [number, V3] => {
      const mean = [...set].reduce((c, n) => add(c, scale(points[n], 1 / set.size)), [0, 0, 0] as V3)
      return [v, mix(points[v], mean, 0.5)]
    })
    for (const [v, p] of moved) points[v] = p
  }

  // ---- ears
  const earLoop = [
    at(8, 3), at(8, 4), at(8, 5), at(8, 6), at(8, 7), at(8, 8), at(9, 8), at(10, 8),
    at(10, 7), at(10, 6), at(10, 5), at(10, 4), at(10, 3), at(9, 3),
  ]
  const base = earLoop.reduce((s, v) => s + points[v][0], 0) / earLoop.length
  const relief = earRings(shape)
  // Where the ear runs into the cheek it goes on from the skin that would lie there without an ear.
  const column = (u: number, y: number): V3 => {
    let j = 3
    while (j < 7 && points[at(u, j + 1)][1] > y) j++
    const [a, b] = [points[at(u, j)], points[at(u, j + 1)]]
    return mix(a, b, clamp((a[1] - y) / (a[1] - b[1]), 0, 1))
  }
  const skinAt = (y: number, z: number) => {
    const [a, b] = [column(8, y), column(10, y)]
    return lerp(a[0], b[0], clamp((a[2] - z) / (a[2] - b[2]), 0, 1))
  }
  const own = [1, 1, 1, 0.95, 0.8, 0.6, 0.4, 0.2]
  const ears = relief.rings.map((ring, i) => ring.map((p, k) => vertex([p[0] + lerp(base, skinAt(p[1], p[2]), attached[k] * (own[i] ?? 0)), p[1], p[2]], i >= relief.canalFrom ? Region.nostril : Region.ear, true)))
  earLoop.forEach((v, i) => {
    const k = (i + 1) % earLoop.length
    faces.push([v, earLoop[k], ears[0][(2 * i + 2) % SPOKES], ears[0][2 * i + 1], ears[0][2 * i]])
  })
  for (let i = 1; i < ears.length; i++) bridge(ears[i - 1], ears[i], true)
  const canal = ears[ears.length - 1], halfway = SPOKES / 2
  for (let k = 0; k < halfway - 1; k++) faces.push([canal[k], canal[k + 1], canal[SPOKES - 2 - k], canal[SPOKES - 1 - k]])
  const earEdge = ears[3]

  // Lash lines, inner corner to outer corner.
  const lidLines = (loop: number[]) => [true, false].map((upper) =>
    along.map(([t, up], i) => ({ t, up, v: loop[i] })).filter((p) => p.t === 0 || p.t === 1 || p.up === upper)
      .sort((a, b) => a.t - b.t).map((p) => p.v))
  const lashes = lidLines(lashLine), wet = lidLines(wetEdge)

  Object.assign(named, {
    n: at(0, 3), g: at(0, 2), prn: wingLoop[11], sn: baseLoop[0], sl: at(0, 11), pg: at(0, 12), gn: at(0, 13), tr: at(0, 0),
    v: cap[0][2], op: at(U, 2), eu: at(9, 2), ft: at(5, 2), zy: at(7, 5), go: at(7, 11), angle: at(7, 13), al: wingLoop[11 - WIDEST],
    en: wetEdge[2], ex: wetEdge[14], ch: border[CORNER], sto: seam[POINTS - 1], stoLow: seam[0], ls: border[POINTS - 1], li: border[0], cph: border[POINTS - 2],
    t: ears[5][5], earTop: earEdge[26], earBottom: earEdge[13], earFront: earEdge[5], earBack: earEdge[22],
  })
  const targets: Record<string, V3> = {
    n: marks.n, g: marks.g, prn: marks.prn, sn: marks.sn, pg: marks.pg, gn: marks.gn,
    zy: marks.zy, go: marks.go, ft: marks.ft, al: marks.al, op: marks.op, eu: [shape.headBreadth / 2, points[at(9, 2)][1], points[at(9, 2)][2]],
    tr: points[at(0, 0)], sl: marks.sl, v: [0, shape.headHeight - 1.3, points[cap[0][2]][2]], // the vault peaks a little behind this point
    en, ex, ch: [shape.mouthWidth / 2, points[border[CORNER]][1], points[border[CORNER]][2]], sto: points[seam[POINTS - 1]], stoLow: points[seam[0]], ls: points[border[POINTS - 1]], li: points[border[0]], cph: points[border[POINTS - 2]], t: marks.t,
  }
  return { points, region, plain, jaw, faces, named, targets, eye, lashes, wet }
}
